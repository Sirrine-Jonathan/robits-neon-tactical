/**
 * Shared avatar/pattern image validation, used by the browser before
 * upload and re-checked on the server (never trust the client).
 * Type is decided by magic bytes, not the file extension, and the
 * declared MIME type must agree with the sniffed type.
 */

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB

export const ALLOWED_IMAGE_TYPES = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
} as const;

export type AllowedImageType = keyof typeof ALLOWED_IMAGE_TYPES;

export const isAllowedImageType = (t: unknown): t is AllowedImageType =>
  typeof t === "string" && t in ALLOWED_IMAGE_TYPES;

/** Sniff PNG / JPEG / WebP from magic bytes; null for anything else. */
export function sniffImageType(bytes: Uint8Array): AllowedImageType | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && // RIFF
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50 // WEBP
  ) return "image/webp";
  return null;
}

export type ImageValidation =
  | { ok: true; contentType: AllowedImageType; extension: string }
  | { ok: false; message: string };

/**
 * Validate an upload's declared MIME type, size, and magic bytes.
 * `bytes` may be just the leading bytes when `size` is given
 * separately (client-side pre-check reads only the file head).
 */
export function validateImageUpload(input: {
  declaredType: unknown;
  size: number;
  bytes: Uint8Array;
  /** Size cap; defaults to the 2 MB upload cap. The client passes
   * its larger pre-crop source cap here. */
  maxBytes?: number;
}): ImageValidation {
  if (!isAllowedImageType(input.declaredType)) {
    return { ok: false, message: "Image must be a PNG, JPEG, or WebP file." };
  }
  if (!Number.isFinite(input.size) || input.size <= 0) {
    return { ok: false, message: "Image file is empty." };
  }
  const maxBytes = input.maxBytes ?? MAX_IMAGE_BYTES;
  if (input.size > maxBytes) {
    return { ok: false, message: `Image must be ${Math.round(maxBytes / (1024 * 1024))} MB or smaller.` };
  }
  const sniffed = sniffImageType(input.bytes);
  if (!sniffed) {
    return { ok: false, message: "That file is not a PNG, JPEG, or WebP image." };
  }
  if (sniffed !== input.declaredType) {
    return { ok: false, message: "Image contents do not match its declared type." };
  }
  return { ok: true, contentType: sniffed, extension: ALLOWED_IMAGE_TYPES[sniffed] };
}
