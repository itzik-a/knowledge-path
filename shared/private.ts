/* Private notes: a note with `private: true` in its frontmatter is kept encrypted in the vault. Its
   frontmatter stays readable (so the file name, topics and dates still work); its body is replaced by
   one encrypted block in the Meld Encrypt plugin's format (inline "gamma", format v3), so Obsidian with
   that plugin decrypts it with the same passphrase, and Obsidian without it hides the block (a %% comment):

     ---
     private: true
     topics: ["[[Philosophy]]"]
     ---
     %%🔐γ <base64> 🔐%%

   The base64 is: 1 byte suite (1) · 3 bytes PBKDF2 iterations (big-endian) · 16 bytes salt · 12 bytes IV ·
   the AES-256-GCM ciphertext and its 16-byte tag. The key is PBKDF2-HMAC-SHA512 of the passphrase and
   salt; the additional authenticated data is JSON.stringify({ version, kdf, cipher }) in that key order.
   Spec: github.com/meld-cp/obsidian-encrypt, docs/dev-notes.md, "Encryption format v3".

   A locked note's title is hidden too. Its file name is neutral ("Locked 3f9a1c2b.md"), and on this device its
   title is the first frontmatter line, `title: "…"`. On the way into the vault that line moves inside the
   encrypted block (as its first line, <!-- knowledge-path title line: "title: …" -->), and comes back out on
   the way in. Journal entries keep their dated names (the date is not hidden).

   A sketch (an SVG in Sketches/) embedded in a locked note is encrypted whole. In the vault it is a small
   valid SVG that shows "Locked sketch" (so Obsidian shows that, not junk), with the drawing encrypted
   the same way in a comment: <!-- 🔐γ <base64> 🔐 --> (base64 never contains "--"). Always the same size,
   so it doesn't even give away how much was drawn. Which sketches: the caller says (`lockedSketch`).

   Encryption happens only on the way into the vault and decryption on the way out (the sync does both),
   so on a device with the passphrase a private note is an ordinary note. No DOM or Node APIs: Web Crypto
   is in browsers and Node alike. */
import { splitFrontmatter } from "./vault.ts";

const ITERATIONS = 220_000;
const MIN_ITER = 220_000, MAX_ITER = 2_000_000;
const SEALED_RE = /^\s*(?:%%)?🔐γ (?:💡[^]*?💡)?([A-Za-z0-9+/]+={0,2}) 🔐(?:%%)?\s*$/u;

/** A `private:` property that says yes: `true`, or `yes` / "true" / "yes" as other apps (and older YAML) write it. */
const saysPrivate = (v: unknown): boolean => v === true || (typeof v === "string" && /^(?:true|yes)$/i.test(v.trim()));

/** A locked note. Also when its frontmatter doesn't parse as YAML but has a `private: true` line: a broken property
    elsewhere must never send the note in the clear (it fails closed). */
export const isPrivate = (text: string): boolean => privateIn(splitFrontmatter(text));
/** The same, from a file already split. */
export function privateIn({ fm, raw }: Pick<ReturnType<typeof splitFrontmatter>, "fm" | "raw">): boolean {
  return saysPrivate(fm.private) || (fm.private == null && raw != null && /^private:[ \t]*(["']?)(?:true|yes)\1[ \t]*(?:#.*)?$/im.test(raw));
}

/** The base64 payload when a body is one encrypted block, else null. */
export function sealedPayload(body: string): string | null {
  return SEALED_RE.exec(body)?.[1] ?? null;
}

/** A file whose body is encrypted (as it is in the vault, or here without the passphrase). */
export const isSealed = (text: string) => sealedPayload(splitFrontmatter(text).body) != null;

/** The file up to and including its frontmatter, and its body. */
function parts(text: string): [string, string] {
  const { body } = splitFrontmatter(text);
  return [text.slice(0, text.length - body.length), body];
}

// ── hidden titles ─────────────────────────────────────────────

const LOCKED_NAME = /^Locked [0-9a-f]{8}$/;
/** A locked note's neutral file name (without .md). */
export const isLockedName = (name: string) => LOCKED_NAME.test(name);
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
/** A neutral name: random, so it says nothing. Until 2026-12-25 a note that was locked got one worked out from its old
    name and the passphrase: with both names, guesses at the passphrase could be tried on it tens of thousands of times
    faster than on the note. */
export const newLockedName = () => `Locked ${hex(crypto.getRandomValues(new Uint8Array(4)))}`;

/** The frontmatter as lines without the --- fences (null when there is none). */
function fmLines(head: string): string[] | null {
  if (!head) return null;
  const lines = head.split(/\r?\n/);
  const end = lines.findIndex((l, i) => i > 0 && /^(---|\.\.\.)[ \t]*$/.test(l));
  return lines.slice(1, end < 0 ? lines.length : end);
}
const fence = (lines: string[]) => `---\n${lines.map((l) => l + "\n").join("")}---\n`;
const isTitleLine = (l: string) => /^title:/.test(l);

/** Set (or with no title, remove) the title, as the first frontmatter line. */
export function withTitle(text: string, title?: string): string {
  const [head, body] = parts(text);
  const lines = (fmLines(head) ?? []).filter((l) => !isTitleLine(l));
  if (title) lines.unshift(`title: ${JSON.stringify(title)}`);
  return (lines.length ? fence(lines) : "") + body;
}

const TITLE_TAG = /^<!-- knowledge-path title line: ("(?:[^"\\\n]|\\.)*") -->\n/;

// ── the crypto ────────────────────────────────────────────────

/** A passphrase kept as a key that can be used but not read out (PLAN.md §43, milestone 169): PBKDF2, for the notes'
    keys. `id` tells one from another (for the session's caches). */
export interface PassKeys { id: string; pbkdf2: CryptoKey }
/** A passphrase as typed, or as this device keeps it. */
export type Pass = string | PassKeys;
const passId = (p: Pass) => (typeof p === "string" ? `s:${p}` : `k:${p.id}`);
const pbkdf2Of = (pass: string) => crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveKey", "deriveBits"]);

/** What this device keeps of a passphrase. */
export async function passKeysOf(pass: string): Promise<PassKeys> {
  return { id: hex(crypto.getRandomValues(new Uint8Array(8))), pbkdf2: await pbkdf2Of(pass) };
}

const b64 = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

function aad(iterations: number, salt: Uint8Array, iv: Uint8Array): Uint8Array {
  return new TextEncoder().encode(JSON.stringify({
    version: "3.0",
    kdf: { name: "PBKDF2", hash: "SHA-512", iterations, salt: b64(salt) },
    cipher: { name: "AES-GCM", keyLength: 256, iv: b64(iv), tagLength: 128 },
  }));
}

// Deriving a key is slow on purpose (~0.1 s on a phone), so keys are kept for the session. Every file this
// device encrypts in a session shares one salt (each still gets its own random IV).
const keys = new Map<string, Promise<CryptoKey>>();
function keyFor(pass: Pass, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const id = `${iterations}:${b64(salt)}:${passId(pass)}`;
  let k = keys.get(id);
  if (!k) {
    k = (typeof pass === "string" ? pbkdf2Of(pass) : Promise.resolve(pass.pbkdf2)).then((m) =>
      crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-512", salt: salt as BufferSource, iterations }, m, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]));
    keys.set(id, k);
  }
  return k;
}
let sessionSalt: { pass: string; salt: Uint8Array } | null = null; // pass: its passId

/** Forget the keys worked out this session (the passphrase changed or was removed). */
export function forgetKeys() { keys.clear(); sessionSalt = null; }

export async function encryptText(plain: string, pass: Pass): Promise<string> {
  if (sessionSalt?.pass !== passId(pass)) sessionSalt = { pass: passId(pass), salt: crypto.getRandomValues(new Uint8Array(16)) };
  const { salt } = sessionSalt;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await keyFor(pass, salt, ITERATIONS);
  const ct = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource, tagLength: 128, additionalData: aad(ITERATIONS, salt, iv) as BufferSource }, key, new TextEncoder().encode(plain)));
  const out = new Uint8Array(32 + ct.length);
  out[0] = 1;
  out[1] = ITERATIONS >>> 16; out[2] = (ITERATIONS >>> 8) & 255; out[3] = ITERATIONS & 255;
  out.set(salt, 4); out.set(iv, 20); out.set(ct, 32);
  return b64(out);
}

/** The text, or null when the passphrase is wrong or the block is damaged. */
export async function decryptText(payload: string, pass: Pass): Promise<string | null> {
  try {
    const bytes = unb64(payload);
    if (bytes.length < 48 || bytes[0] !== 1) return null;
    const iterations = bytes[1] * 65536 + bytes[2] * 256 + bytes[3];
    if (iterations < MIN_ITER || iterations > MAX_ITER) return null;
    const salt = bytes.slice(4, 20), iv = bytes.slice(20, 32);
    const key = await keyFor(pass, salt, iterations);
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv as BufferSource, tagLength: 128, additionalData: aad(iterations, salt, iv) as BufferSource }, key, bytes.slice(32) as BufferSource);
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}

// ── whole files ───────────────────────────────────────────────

/** A file as it goes into the vault: a private note's body encrypted; anything else as it is. */
export async function sealFile(text: string, pass: Pass): Promise<string> {
  if (!isPrivate(text)) return text;
  let [head, body] = parts(text);
  if (sealedPayload(body) != null) return text; // already encrypted (this device couldn't read it)
  const lines = fmLines(head)!;
  const t = lines.findIndex(isTitleLine);
  if (t >= 0) {
    body = `<!-- knowledge-path title line: ${JSON.stringify(lines[t])} -->\n${body}`;
    head = fence(lines.filter((_, i) => i !== t));
  }
  return `${head}%%🔐γ ${await encryptText(body, pass)} 🔐%%\n`;
}

/** A file as it comes out of the vault: an encrypted body decrypted. Null when the passphrase doesn't open it. */
export async function openFile(text: string, pass: Pass): Promise<string | null> {
  const [head, body] = parts(text);
  const payload = sealedPayload(body);
  if (payload == null) return text;
  let plain = await decryptText(payload, pass);
  if (plain == null) return null;
  const m = TITLE_TAG.exec(plain);
  if (!m) return head + plain;
  plain = plain.slice(m[0].length);
  const lines = fmLines(head) ?? [];
  return fence([JSON.parse(m[1]) as string, ...lines]) + plain;
}

/** A locked note this device can't read, with a title line in the clear (it can't be encrypted here). */
const titleInClear = (text: string) => isSealed(text) && (fmLines(parts(text)[0]) ?? []).some(isTitleLine);

// ── sketches ──────────────────────────────────────────────────

const SKETCH_MARK = 'data-locked-sketch="knowledge-path"';
const SKETCH_RE = /<!-- 🔐γ ([A-Za-z0-9+/]+={0,2}) 🔐 -->/u;
const isSvg = (path: string) => /\.svg$/i.test(path);

export const isSealedSketch = (text: string) => text.includes(SKETCH_MARK) && SKETCH_RE.test(text);

/** The vault's copy of a locked sketch: a "Locked sketch" picture with the drawing encrypted inside. */
export async function sealSketch(svg: string, pass: Pass): Promise<string> {
  if (isSealedSketch(svg)) return svg;
  const grey = "#8E8E93";
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 240" width="1000" height="240" ${SKETCH_MARK}>`,
    `<!-- 🔐γ ${await encryptText(svg, pass)} 🔐 -->`,
    `<rect x="4" y="4" width="992" height="232" rx="28" fill="none" stroke="${grey}" stroke-width="3" stroke-dasharray="14 12"/>`,
    `<g fill="none" stroke="${grey}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"><rect x="345" y="104" width="64" height="50" rx="10"/><path d="M359 104V88a18 18 0 0 1 36 0v16"/></g>`,
    `<text x="435" y="142" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="40" font-weight="600" fill="${grey}">Locked sketch</text>`,
    `</svg>`,
    "",
  ].join("\n");
}

/** A locked sketch's drawing, or null when the passphrase doesn't open it. Anything else as it is. */
export async function openSketch(text: string, pass: Pass): Promise<string | null> {
  if (!isSealedSketch(text)) return text;
  return decryptText(SKETCH_RE.exec(text)![1], pass);
}

// ── the app's own files about a locked page ───────────────────

/** The app's data about a locked page (what the coach said of it, shared/coach.ts) starts `{"private":true,`; in the
    vault, and here without the passphrase, it's `{"private":true,"sealed":"<base64>"}` with the whole file inside. */
const isJson = (path: string) => path.endsWith(".json");
const SEALED_JSON = /^\{"private":true,"sealed":"([A-Za-z0-9+/]+={0,2})"\}\s*$/;
const isPrivateJson = (text: string) => text.startsWith('{"private":true,');

// ── any of them ───────────────────────────────────────────────

/** Still encrypted on this device: a locked note's body, a locked sketch, or the app's data about a locked page. */
export const isSealedFile = (path: string, text: string) =>
  (isSvg(path) ? isSealedSketch(text) : isJson(path) ? SEALED_JSON.test(text) : path.endsWith(".md") && isSealed(text));
/** A file that says itself it's locked (a sketch doesn't: its note does). */
export const isPrivateFile = (path: string, text: string) => (isJson(path) ? isPrivateJson(text) : path.endsWith(".md") && isPrivate(text));
/** Null when the passphrase doesn't open it. */
export async function openAny(path: string, text: string, pass: Pass): Promise<string | null> {
  if (isSvg(path)) return openSketch(text, pass);
  if (!isJson(path)) return openFile(text, pass);
  const m = SEALED_JSON.exec(text);
  return m ? decryptText(m[1], pass) : text;
}
/** A locked file (`isPrivateFile`, or a locked note's sketch) as it leaves this device. */
export async function sealAny(path: string, text: string, pass: Pass): Promise<string> {
  if (isSealedFile(path, text)) return text;
  return isSvg(path) ? sealSketch(text, pass) : isJson(path) ? `{"private":true,"sealed":"${await encryptText(text, pass)}"}\n` : sealFile(text, pass);
}

/** The sync's codec (src/lib/vaultsync.ts `Codec`), with this device's passphrase ("" when it has none) and
    which sketches are in a locked note. `closed`: the PIN lock has them closed for now. */
export function makeCodec(passphrase: () => Pass | null, lockedSketch: (path: string) => boolean = () => false, closed: () => boolean = () => false) {
  return {
    /** Changed here and in the vault while neither can be read: merged once the notes are open. */
    waits: (path: string, mine: string, theirs: string) => closed() && isSealedFile(path, mine) && isSealedFile(path, theirs),
    async open(path: string, text: string): Promise<string> {
      const pass = passphrase();
      if (!pass || !isSealedFile(path, text)) return text;
      return (await openAny(path, text, pass)) ?? text;
    },
    async seal(path: string, text: string): Promise<string | null> {
      if (path.endsWith(".md") && isPrivate(text) && titleInClear(text)) return null;
      const locked = (isSvg(path) ? lockedSketch(path) : isPrivateFile(path, text)) && !isSealedFile(path, text);
      if (!locked) return text;
      const pass = passphrase();
      if (!pass) return null; // never send a locked note, or what goes with it, in the clear
      return sealAny(path, text, pass);
    },
  };
}
