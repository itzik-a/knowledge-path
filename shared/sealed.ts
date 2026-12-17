/* The vault sealed for the sync service (PLAN.md §43, milestone 172). Web Crypto only.

   - One random 32-byte **master** per vault. From it (HKDF-SHA-256) two keys this device keeps and can't read out:
     `enc` (AES-256-GCM) seals every file and chunk, `ids` (HMAC-SHA-256) names files.
   - The master goes to the service only **wrapped** with the passphrase, in the same Meld v3 block as locked notes
     (`mv1:` + shared/private.ts encryptText), so a new device opens it with the passphrase.
   - A file's id is the HMAC of its path (32 hex): the same path meets on one id on every device, and the service
     can't tell what it is.
   - A file's body: [1][flags][12 IV][AES-GCM of {"p": path, "t": text}, deflated when flags & 1], the id as
     associated data, so a body can't be moved to another id.
   - A big file is a **manifest** in the vault (a small JSON text at the file's own path) and its bytes as sealed
     chunks of up to 8 MiB in R2, each with "fid:n" as associated data. */
import { decryptText, encryptText, type Pass } from "./private.ts";

export interface VaultKeys { enc: CryptoKey; ids: CryptoKey }

export const CHUNK = 8 * 1024 * 1024;
const enc = new TextEncoder();
const dec = new TextDecoder();
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const b64 = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export const newMaster = () => crypto.getRandomValues(new Uint8Array(32));

/** The keys from a master. `extractable` only for tests. */
export async function keysFrom(master: Uint8Array): Promise<VaultKeys> {
  const base = await crypto.subtle.importKey("raw", master as BufferSource, "HKDF", false, ["deriveKey"]);
  const hkdf = (info: string) => ({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: enc.encode(info) });
  return {
    enc: await crypto.subtle.deriveKey(hkdf("minervault enc v1"), base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]),
    ids: await crypto.subtle.deriveKey(hkdf("minervault ids v1"), base, { name: "HMAC", hash: "SHA-256", length: 256 }, false, ["sign"]),
  };
}

/** The master wrapped with the passphrase, for the service. */
export async function wrapMaster(master: Uint8Array, pass: Pass): Promise<string> {
  return `mv1:${await encryptText(b64(master), pass)}`;
}
/** The master, or null when the passphrase doesn't open it. */
export async function unwrapMaster(wrapped: string, pass: Pass): Promise<Uint8Array | null> {
  if (!wrapped.startsWith("mv1:")) return null;
  const raw = await decryptText(wrapped.slice(4), pass);
  if (raw == null) return null;
  try { const m = unb64(raw); return m.length === 32 ? m : null; } catch { return null; }
}

/** The service's id for a path. */
export async function fileIdOf(keys: VaultKeys, path: string): Promise<string> {
  return hex(await crypto.subtle.sign("HMAC", keys.ids, enc.encode(`path:${path}`))).slice(0, 32);
}
/** A new big file's id (random: a new upload never overwrites an old one's chunks). */
export const newFid = () => hex(crypto.getRandomValues(new Uint8Array(16)));

async function deflate(b: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer());
}
async function inflate(b: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
}

async function sealBytes(key: CryptoKey, aad: string, plain: Uint8Array, flags: number): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource, additionalData: enc.encode(aad) }, key, plain as BufferSource));
  const out = new Uint8Array(14 + ct.length);
  out[0] = 1; out[1] = flags; out.set(iv, 2); out.set(ct, 14);
  return out;
}
async function openBytes(key: CryptoKey, aad: string, sealed: Uint8Array): Promise<{ plain: Uint8Array; flags: number }> {
  if (sealed.length < 30 || sealed[0] !== 1) throw new Error("not a sealed body");
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: sealed.slice(2, 14) as BufferSource, additionalData: enc.encode(aad) }, key, sealed.slice(14) as BufferSource));
  return { plain, flags: sealed[1] };
}

/** A file as the service keeps it. */
export async function sealFileBody(keys: VaultKeys, id: string, path: string, text: string): Promise<Uint8Array> {
  const raw = enc.encode(JSON.stringify({ p: path, t: text }));
  const small = raw.length > 200 ? await deflate(raw) : raw;
  return small.length < raw.length ? sealBytes(keys.enc, id, small, 1) : sealBytes(keys.enc, id, raw, 0);
}
/** A file from the service: its path and text. Throws when it isn't this vault's or was tampered with. */
export async function openFileBody(keys: VaultKeys, id: string, sealed: Uint8Array): Promise<{ path: string; text: string }> {
  const { plain, flags } = await openBytes(keys.enc, id, sealed);
  const j = JSON.parse(dec.decode(flags & 1 ? await inflate(plain) : plain)) as { p: unknown; t: unknown };
  if (typeof j.p !== "string" || typeof j.t !== "string") throw new Error("not a vault file");
  return { path: j.p, text: j.t };
}

export const sealChunk = (keys: VaultKeys, fid: string, n: number, bytes: Uint8Array) => sealBytes(keys.enc, `${fid}:${n}`, bytes, 0);
export async function openChunk(keys: VaultKeys, fid: string, n: number, sealed: Uint8Array): Promise<Uint8Array> {
  return (await openBytes(keys.enc, `${fid}:${n}`, sealed)).plain;
}

// ── manifests ─────────────────────────────────────────────────

export interface Manifest { fid: string; size: number; chunks: number; type: string }
const MARK = "minervault-file";

export const manifestText = (m: Manifest) => JSON.stringify({ [MARK]: 1, ...m });
export function readManifest(text: string): Manifest | null {
  try {
    const j = JSON.parse(text) as Record<string, unknown>;
    if (j[MARK] !== 1 || typeof j.fid !== "string" || !/^[0-9a-f]{32}$/.test(j.fid) || typeof j.size !== "number" || typeof j.chunks !== "number") return null;
    return { fid: j.fid, size: j.size, chunks: j.chunks, type: typeof j.type === "string" ? j.type : "application/octet-stream" };
  } catch { return null; }
}
