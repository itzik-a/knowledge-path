/* Locked files (attachments): PDFs, pictures, text or any other file put in a note, always encrypted
   (DOM- and Node-free; Web Crypto). PLAN.md §25.

   In the vault a file is `Attachments/<12 hex>.enc`, embedded in its note as `![[Attachments/<12 hex>.enc]]`.
   Its name, type and bytes are all inside the encryption, so the vault shows only a random name and a size.
   Binary, so outside the text sync (like PDFs): the contents API puts and fetches it, and this device keeps
   the encrypted bytes (IndexedDB "blobs"); they're decrypted only to be shown.

   The bytes are encrypted with the vault's **files key** (a random AES-256-GCM key), not the passphrase
   itself, so changing the passphrase re-wraps one key instead of every file. The files key lives in
   `.hub/attachments.json`, wrapped with the passphrase in the same Meld Encrypt v3 block as locked notes
   (PBKDF2-SHA512 220k → AES-256-GCM; `encryptText`), one key a line:

     {"keys":[
     {"id":"<16 hex>","key":"<Meld base64 of the raw key, base64>"}
     ]}

   A file's layout: "KPF" · version 1 (4 bytes) · the key's id (8 bytes) · IV (12 bytes) · AES-GCM
   ciphertext + 16-byte tag, with those first 24 bytes as additional data. The plaintext is a 4-byte
   big-endian length · that many bytes of JSON `{ name, type, size, was? }` · the file's bytes. */
import { decryptText, encryptText, type Pass } from "./private.ts";

export const ATTACH_FOLDER = "Attachments";
/** The app data file with the wrapped files key(s). */
export const KEYS_FILE = ".hub/attachments.json";

export interface FileMeta {
  name: string; type: string; size: number;
  /** the picture it was (`Images/x.jpg`) until its note was locked: it's one again when the note is unlocked */
  was?: string;
}
export interface KeyEntry { id: string; key: string }

const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
const unhex = (s: string) => Uint8Array.from(s.match(/../g) ?? [], (h) => parseInt(h, 16));
const b64 = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

const PATH_RE = /^Attachments\/[0-9a-f]{12}\.enc$/;
export const isAttachmentPath = (p: string) => PATH_RE.test(p);
/** A new file's path (random, so it says nothing about the file). */
export const newAttachmentPath = () => `${ATTACH_FOLDER}/${hex(crypto.getRandomValues(new Uint8Array(6)))}.enc`;

/** The path, and what's after a bar: a picture's alt text and width, from before its note was locked. */
const EMBED_RE = /!\[\[(Attachments\/[0-9a-f]{12}\.enc)((?:\|[^\]]*)?)\]\]/g;
/** The files a note embeds, in order, each once. */
export function attachmentEmbeds(text: string): string[] {
  return [...new Set([...text.matchAll(EMBED_RE)].map((m) => m[1]))];
}
export const attachmentEmbed = (path: string) => `![[${path}]]`;
/** The body with each embed of a file `to` knows pointing at something else, what's after its bar as it was. */
export const swapAttachments = (body: string, to: (path: string) => string | undefined) =>
  body.replace(EMBED_RE, (as: string, path: string, rest: string) => { const next = to(path); return next ? `![[${next}${rest}]]` : as; });

/** The body with a file's embed taken out (its line too, when the embed was alone on it). */
export function removeAttachmentEmbed(body: string, path: string): string {
  const e = `!\\[\\[${path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\\|[^\\]]*)?\\]\\]`;
  return body.replace(new RegExp(`^[ \\t]*${e}[ \\t]*\\r?\\n?`, "m"), "").replace(new RegExp(e, "g"), "");
}

/** The body with embeds for these files added at the end, each on its own line. */
export function appendAttachments(body: string, paths: string[]): string {
  const add = paths.map(attachmentEmbed).join("\n");
  if (!body.trim()) return add + "\n";
  return body.replace(/\s*$/, "") + "\n\n" + add + "\n";
}

/** What kind of viewer a file gets. */
export function fileKind(m: Pick<FileMeta, "name" | "type">): "image" | "pdf" | "epub" | "text" | "other" {
  const t = m.type.toLowerCase(), n = m.name.toLowerCase();
  if (t === "application/epub+zip" || /\.epub(\.zip)?$/.test(n)) return "epub"; // .epub.zip: a zipped EPUB folder (Apple Books)
  if (/^image\/(png|jpe?g|gif|webp|avif|heic|heif|bmp|svg\+xml)$/.test(t) || /\.(png|jpe?g|gif|webp|avif|heic|heif|bmp)$/.test(n)) return "image";
  if (t === "application/pdf" || n.endsWith(".pdf")) return "pdf";
  if (t.startsWith("text/") || /\.(txt|md|markdown|csv|tsv|json|log|ya?ml|xml|ini|conf)$/.test(n)) return "text";
  return "other";
}

// ── the files key ─────────────────────────────────────────────

/** The keys in a keys file (any that don't read are left out). */
export function keysOf(text: string | undefined | null): KeyEntry[] {
  if (!text) return [];
  try {
    const j = JSON.parse(text) as { keys?: unknown };
    return Array.isArray(j.keys) ? j.keys.filter((k): k is KeyEntry => !!k && typeof k.id === "string" && /^[0-9a-f]{16}$/.test(k.id) && typeof k.key === "string") : [];
  } catch {
    return [];
  }
}

/** A keys file, one key a line (so two devices' edits merge line by line). */
export function keysFile(keys: KeyEntry[]): string {
  return `{"keys":[\n${keys.map((k) => JSON.stringify({ id: k.id, key: k.key })).join(",\n")}\n]}\n`;
}

/** A new files key, its id, and the key wrapped with the passphrase for the keys file. */
export async function newFilesKey(pass: Pass): Promise<{ entry: KeyEntry; key: CryptoKey }> {
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const id = hex(crypto.getRandomValues(new Uint8Array(8)));
  const key = await crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
  return { entry: { id, key: await encryptText(b64(raw), pass) }, key };
}

/** A wrapped key opened with the passphrase, or null when it doesn't open it. */
export async function unwrapKey(entry: KeyEntry, pass: Pass): Promise<CryptoKey | null> {
  const raw = await decryptText(entry.key, pass);
  if (raw == null) return null;
  try {
    const bytes = unb64(raw);
    if (bytes.length !== 32) return null;
    return await crypto.subtle.importKey("raw", bytes, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
  } catch {
    return null;
  }
}

// ── a file ────────────────────────────────────────────────────

const MAGIC = [0x4b, 0x50, 0x46, 1]; // "KPF", version 1
const HEAD = 24; // magic 4 · key id 8 · IV 12

/** The id of the key a sealed file needs (null when it isn't one). */
export function keyIdOf(sealed: Uint8Array): string | null {
  if (sealed.length < HEAD + 16 || MAGIC.some((b, i) => sealed[i] !== b)) return null;
  return hex(sealed.subarray(4, 12));
}

/** Encrypt a file with the files key. */
export async function sealBytes(bytes: Uint8Array, meta: FileMeta, key: CryptoKey, keyId: string): Promise<Uint8Array> {
  const head = new Uint8Array(HEAD);
  head.set(MAGIC, 0);
  head.set(unhex(keyId), 4);
  head.set(crypto.getRandomValues(new Uint8Array(12)), 12);
  const m = new TextEncoder().encode(JSON.stringify({ name: meta.name, type: meta.type, size: meta.size, was: meta.was }));
  const plain = new Uint8Array(4 + m.length + bytes.length);
  new DataView(plain.buffer).setUint32(0, m.length);
  plain.set(m, 4);
  plain.set(bytes, 4 + m.length);
  const ct = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: head.slice(12) as BufferSource, tagLength: 128, additionalData: head as BufferSource }, key, plain as BufferSource));
  const out = new Uint8Array(HEAD + ct.length);
  out.set(head, 0);
  out.set(ct, HEAD);
  return out;
}

/** A sealed file's name, type and bytes; null when the key doesn't open it or it's damaged. */
export async function openBytes(sealed: Uint8Array, key: CryptoKey): Promise<{ meta: FileMeta; bytes: Uint8Array } | null> {
  if (keyIdOf(sealed) == null) return null;
  try {
    const head = sealed.subarray(0, HEAD);
    const plain = new Uint8Array(await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: sealed.slice(12, 24) as BufferSource, tagLength: 128, additionalData: head.slice() as BufferSource }, key, sealed.subarray(HEAD) as BufferSource));
    const n = new DataView(plain.buffer, plain.byteOffset).getUint32(0);
    if (4 + n > plain.length) return null;
    const j = JSON.parse(new TextDecoder().decode(plain.subarray(4, 4 + n))) as Partial<FileMeta>;
    const bytes = plain.subarray(4 + n);
    return { meta: { name: typeof j.name === "string" && j.name ? j.name : "File", type: typeof j.type === "string" ? j.type : "", size: bytes.length, ...(typeof j.was === "string" ? { was: j.was } : {}) }, bytes };
  } catch {
    return null;
  }
}
