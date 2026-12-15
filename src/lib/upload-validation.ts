// ============================================================
// Upload validation helpers — magic-byte signatures + allowlist
// ------------------------------------------------------------
// Extracted from /api/admin/upload/route.ts so the magic-byte check
// can be unit-tested without spinning up a server / DB / sharp.
//
// SECURITY HARDENING (this revision):
//   1. WebP now requires BOTH "RIFF" at offset 0 AND "WEBP" at
//      offset 8 — previously ANY RIFF container (WAV audio, AVI
//      video) was accepted as image/webp.
//   2. `isBlockedExecutable` — hard blocklist of executable /
//      script container signatures (PE, ELF, Mach-O, shebang,
//      PHP, ASP/JSP). These are rejected BEFORE the allowlist is
//      even consulted (fail-closed, defense in depth — an EXE can
//      never be stored on the site's origin).
//   3. SVG IS NOW STRICTLY BLACKLISTED. SVG is XML text with a full
//      scripting surface (<script>, on*, javascript: URIs, XXE
//      entities, SMIL animations) that executes ON OUR ORIGIN when
//      a victim navigates to the stored file directly. Per the
//      hardening spec ("strictly blacklist executable and scriptable
//      extensions — SVG, HTML, HTM, JS, PHP, EXE, SH…") the entire
//      SVG branch (accept + sanitize) has been REMOVED: uploads
//      declaring or sniffing as SVG are rejected with 415. The old
//      sanitizeSvg code is intentionally deleted — no text/xml
//      upload path may exist on this origin.
//   4. `detectImageKind` — pure CONTENT sniffing from the buffer
//      (JPEG / PNG / GIF / WebP). The client-supplied MIME type is
//      used ONLY as a cross-check hint, never as the source of
//      truth: the stored extension is derived from what the BYTES
//      actually are.
//   5. `BLOCKED_EXTENSIONS` — extension blacklist enforced on the
//      client-supplied filename AND on anything the buffer sniffs
//      as (defense in depth for storage-side routing).
// ============================================================

export const MAX_IMAGE_SIZE = 10 * 1024 * 1024; // 10 MB
export const MAX_VIDEO_SIZE = 250 * 1024 * 1024; // 250 MB (raised from 50 MB — professional + premium media support)

export interface FileSpec {
  ext: string;
  kind: "image" | "video";
  maxSize: number;
  // Magic-byte signatures (any match = accepted). Each entry is a
  // [offset, hex-bytes] tuple. We check the first one that matches.
  magic: { offset: number; bytes: string }[];
  // Additional signatures that must ALL match (AND-chain) — used when
  // a single offset is not enough (e.g. WebP = RIFF at 0 AND WEBP at
  // 8, otherwise WAV/AVI RIFF containers would pass as images).
  magicRequire?: { offset: number; bytes: string }[];
}

export const ALLOWED_FILES: Record<string, FileSpec> = {
  "image/jpeg": {
    ext: "jpg",
    kind: "image",
    maxSize: MAX_IMAGE_SIZE,
    magic: [{ offset: 0, bytes: "ffd8ff" }],
  },
  "image/png": {
    ext: "png",
    kind: "image",
    maxSize: MAX_IMAGE_SIZE,
    magic: [{ offset: 0, bytes: "89504e470d0a1a0a" }],
  },
  "image/webp": {
    ext: "webp",
    kind: "image",
    maxSize: MAX_IMAGE_SIZE,
    magic: [{ offset: 0, bytes: "52494646" }], // RIFF....WEBP
    // AND-chain: RIFF alone matches WAV/AVI containers too. A real
    // WebP has "WEBP" at offset 8 — require it (fixes RIFF confusion).
    magicRequire: [{ offset: 8, bytes: "57454250" }],
  },
  "image/gif": {
    ext: "gif",
    kind: "image",
    maxSize: MAX_IMAGE_SIZE,
    magic: [
      { offset: 0, bytes: "474946383761" }, // GIF87a
      { offset: 0, bytes: "474946383961" }, // GIF89a
    ],
  },
  "video/mp4": {
    ext: "mp4",
    kind: "video",
    maxSize: MAX_VIDEO_SIZE,
    magic: [
      // ftyp box at offset 4: "ftyp" = 66 74 79 70
      { offset: 4, bytes: "66747970" },
    ],
  },
  "video/webm": {
    ext: "webm",
    kind: "video",
    maxSize: MAX_VIDEO_SIZE,
    magic: [
      { offset: 0, bytes: "1a45dfa3" }, // EBML header
    ],
  },
};

// ============================================================
// STRICT EXTENSION BLACKLIST
// ------------------------------------------------------------
// Executable / scriptable / active-content extensions are rejected
// outright — regardless of declared MIME, magic bytes, or storage
// destination. Next.js serves public/ as STATIC FILES, so a stored
// .svg/.html/.js is active content ON OUR ORIGIN. (The legacy
// web.config / .htaccess files that used to "sandbox" the uploads
// folder were IIS/Apache concepts with ZERO effect on the Node
// runtime — they have been removed from the tree; this blacklist is
// the runtime-enforced replacement.)
// ============================================================

export const BLOCKED_EXTENSIONS: ReadonlySet<string> = new Set([
  // Scriptable / active content (executes in the browser on our origin)
  "svg", "html", "htm", "xhtml", "js", "mjs", "cjs", "ts", "jsx", "tsx",
  "htm", "shtml", "xml", "xsl", "xslt", "vml",
  // Server-side script languages
  "php", "php3", "php4", "php5", "php7", "phtml", "phps", "phar",
  "asp", "aspx", "asa", "asax", "ascx", "asmx", "ashx",
  "jsp", "jspx", "jspa", "jsw", "jsv", "jspf",
  "cfm", "cfml", "cfc", "shtml", "stm", "shtm",
  "py", "pyc", "pyo", "pl", "pm", "cgi", "fcgi", "sh", "bash", "zsh", "fish",
  "rb", "lua", "ps1", "psm1", "bat", "cmd", "com", "vbs", "vbe", "wsf", "wsh", "scpt",
  // Compiled executables / libraries / installers
  "exe", "dll", "so", "dylib", "bin", "o", "a", "out", "run",
  "msi", "msp", "mst", "dmg", "pkg", "deb", "rpm", "apk", "aab", "ipa",
  "jar", "war", "ear", "class", "wasm",
  "scr", "pif", "gadget", "inf", "reg", "lnk", "url", "cpl", "msc", "drv", "sys",
  // Archives that commonly carry payloads
  "zip", "rar", "7z", "gz", "bz2", "xz", "tar", "tgz",
  // Documents with macro/script engines
  "doc", "dot", "docx", "dotx", "docm", "dotm",
  "xls", "xlt", "xlsx", "xltx", "xlsm", "xltm",
  "ppt", "pot", "pptx", "potx", "pptm", "potm",
  "hta", "crt", "pem", "key",
]);

/** True when a filename's extension is on the strict blacklist. */
export function isBlockedExtension(filename: string): boolean {
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  return BLOCKED_EXTENSIONS.has(ext);
}

/**
 * Verify the actual file content matches one of the allowed magic-byte
 * signatures. This defeats `file.type` spoofing (e.g. sending an EXE
 * with `Content-Type: image/jpeg`).
 */
export function matchesMagic(buf: Buffer, spec: FileSpec): boolean {
  // AND-chain first — if the spec requires extra offsets, EVERY one
  // must match (WebP: RIFF@0 + WEBP@8).
  if (spec.magicRequire) {
    for (const sig of spec.magicRequire) {
      const expected = Buffer.from(sig.bytes, "hex");
      if (buf.length < sig.offset + expected.length) return false;
      const actual = buf.subarray(sig.offset, sig.offset + expected.length);
      if (!actual.equals(expected)) return false;
    }
  }
  for (const sig of spec.magic) {
    const expected = Buffer.from(sig.bytes, "hex");
    if (buf.length < sig.offset + expected.length) continue;
    const actual = buf.subarray(sig.offset, sig.offset + expected.length);
    if (actual.equals(expected)) return true;
  }
  return false;
}

// ============================================================
// Executable / script container BLOCKLIST
// ------------------------------------------------------------
// SECURITY: strictly disallow storing executables or server-side
// script files on the site's origin — a stored .exe/.php/.jsp can
// be socially engineered into execution (or executed by a future
// misconfigured server). Checked BEFORE the allowlist so a file
// that happens to also match an allowed signature is still
// rejected (fail-closed).
// ============================================================

export interface BlockedSignature {
  name: string;
  offset: number;
  bytes: string;
}

export const BLOCKED_SIGNATURES: BlockedSignature[] = [
  { name: "Windows PE executable", offset: 0, bytes: "4d5a" }, // MZ
  { name: "ELF executable", offset: 0, bytes: "7f454c46" },
  { name: "Mach-O binary", offset: 0, bytes: "cffaedfe" },
  { name: "Mach-O/Java class file", offset: 0, bytes: "cafebabe" },
  { name: "shell script (shebang)", offset: 0, bytes: "2321" }, // #!
  { name: "PHP script", offset: 0, bytes: "3c3f706870" }, // <?php
];

/**
 * True when the buffer starts with a known executable/script
 * signature, or when its textual head looks like PHP/ASP/JSP/HTML.
 * Returns a human-readable reason, or null when the buffer is clean.
 * Used to hard-reject uploads regardless of the declared MIME type.
 */
export function isBlockedExecutable(buf: Buffer): string | null {
  for (const sig of BLOCKED_SIGNATURES) {
    const expected = Buffer.from(sig.bytes, "hex");
    if (buf.length < sig.offset + expected.length) continue;
    const actual = buf.subarray(sig.offset, sig.offset + expected.length);
    if (actual.equals(expected)) return sig.name;
  }
  // Textual script containers — sniff the first 256 bytes.
  const head = buf.subarray(0, 256).toString("latin1").trimStart();
  if (/^<\?(php|=)/i.test(head)) return "PHP script";
  if (/^<%[@\s]/.test(head)) return "ASP/JSP script";
  if (/^<(!DOCTYPE html|html[\s>])/i.test(head)) return "HTML document";
  return null;
}

// ============================================================
// SERVER-SIDE CONTENT SNIFFING — the source of truth
// ------------------------------------------------------------
// The client-supplied MIME type is NEVER trusted to decide what a
// file IS. These pure functions read the actual bytes and report
// the detected kind; the upload route uses the detected kind to
// pick the stored extension and cross-checks the declared MIME
// against it (a mismatch is rejected — the burden of consistency
// is on the sender, never on our storage).
// ============================================================

export type SniffedKind =
  | { kind: "image"; mime: "image/jpeg" | "image/png" | "image/gif" | "image/webp" }
  | { kind: "video"; mime: "video/mp4" | "video/webm" }
  | { kind: "blocked"; reason: string }
  | { kind: "text"; reason: string }
  | { kind: "unknown" };

function startsWith(buf: Buffer, hex: string, offset = 0): boolean {
  const expected = Buffer.from(hex, "hex");
  if (buf.length < offset + expected.length) return false;
  return buf.subarray(offset, offset + expected.length).equals(expected);
}

/** Detect an SVG / XML / HTML text payload (active content — rejected). */
function sniffText(buf: Buffer): string | null {
  const head = buf
    .subarray(0, 512)
    .toString("latin1")
    .replace(/^\uFEFF/, "")
    .trimStart();
  if (/^(<\?xml[\s\S]*?\?>\s*)?(<!DOCTYPE\s+svg[\s>]|<svg[\s>])/i.test(head)) {
    return "SVG image (active content)";
  }
  if (/^<(!DOCTYPE\s+html|html[\s>])/i.test(head)) return "HTML document";
  if (/^<\?(php|=)/i.test(head)) return "PHP script";
  if (/^<%[@\s]/.test(head)) return "ASP/JSP script";
  return null;
}

/**
 * Sniff the ACTUAL content type from the buffer's magic bytes /
 * textual head. Returns the detected kind, or a rejection reason
 * for executable/scriptable/textual payloads.
 */
export function sniffContent(buf: Buffer): SniffedKind {
  // Executable blocklist FIRST (fail-closed, before any allowlist).
  const blocked = isBlockedExecutable(buf);
  if (blocked) return { kind: "blocked", reason: blocked };

  const text = sniffText(buf);
  if (text) return { kind: "text", reason: text };

  // Images (binary magic bytes).
  if (startsWith(buf, "ffd8ff")) return { kind: "image", mime: "image/jpeg" };
  if (startsWith(buf, "89504e470d0a1a0a")) return { kind: "image", mime: "image/png" };
  if (startsWith(buf, "474946383761") || startsWith(buf, "474946383961")) {
    return { kind: "image", mime: "image/gif" };
  }
  if (startsWith(buf, "52494646") && startsWith(buf, "57454250", 8)) {
    return { kind: "image", mime: "image/webp" };
  }
  // Videos.
  if (startsWith(buf, "66747970", 4)) return { kind: "video", mime: "video/mp4" };
  if (startsWith(buf, "1a45dfa3")) return { kind: "video", mime: "video/webm" };

  return { kind: "unknown" };
}

/**
 * Cross-check the DECLARED MIME type against the SNIFFED content.
 * Returns null when they agree (or the declaration is empty and the
 * sniff succeeded), or a human-readable mismatch reason. The stored
 * extension ALWAYS comes from the sniffed kind — never from the
 * client's claim.
 */
export function crossCheckMime(declared: string, sniffed: SniffedKind): string | null {
  const clean = declared.toLowerCase().split(";")[0].trim();
  if (clean === "") return null; // no claim — the sniff alone decides
  if (sniffed.kind === "image" || sniffed.kind === "video") {
    if (clean !== sniffed.mime) {
      return `declared ${clean} but content is ${sniffed.mime}`;
    }
  }
  return null;
}
