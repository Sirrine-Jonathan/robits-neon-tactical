import {
  MAX_IMAGE_BYTES,
  validateImageUpload,
  type AllowedImageType,
} from "./imageValidation";

/** Source files bigger than this are rejected before decoding. */
export const MAX_SOURCE_BYTES = 12 * 1024 * 1024;
/** Cropped uploads are square and at most this many pixels per side. */
export const CROPPED_SIZE = 512;

export interface PreparedImage {
  blob: Blob;
  contentType: AllowedImageType;
  previewUrl: string;
}

/**
 * Validate a picked file (MIME type + magic bytes, not extension),
 * center-crop it square, and resize it for upload. The server
 * re-validates everything; this keeps uploads small and square.
 */
export async function prepareImageUpload(file: File): Promise<PreparedImage> {
  if (file.size > MAX_SOURCE_BYTES) {
    throw new Error("Image must be 12 MB or smaller before cropping.");
  }
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  // Source may be up to MAX_SOURCE_BYTES; it is cropped/resized
  // below and the cropped blob is checked against MAX_IMAGE_BYTES.
  const check = validateImageUpload({
    declaredType: file.type,
    size: file.size,
    bytes: head,
    maxBytes: MAX_SOURCE_BYTES,
  });
  if (!check.ok) throw new Error(check.message);

  const bitmap = await loadBitmap(file);
  try {
    const side = Math.min(bitmap.width, bitmap.height);
    const out = Math.min(CROPPED_SIZE, side);
    const canvas = document.createElement("canvas");
    canvas.width = out;
    canvas.height = out;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not process that image in this browser.");
    ctx.drawImage(
      bitmap.source,
      (bitmap.width - side) / 2,
      (bitmap.height - side) / 2,
      side,
      side,
      0,
      0,
      out,
      out
    );
    const blob = await canvasBlob(canvas, check.contentType);
    if (!blob) throw new Error("Could not process that image in this browser.");
    if (blob.size > MAX_IMAGE_BYTES) {
      throw new Error("Cropped image is still over 2 MB. Try a simpler image.");
    }
    const contentType = (blob.type || check.contentType) as AllowedImageType;
    return { blob, contentType, previewUrl: URL.createObjectURL(blob) };
  } finally {
    bitmap.close?.();
  }
}

async function loadBitmap(
  file: File
): Promise<{ source: CanvasImageSource; width: number; height: number; close?: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(file);
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch {
      /* fall through to <img> decoding */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("That file could not be read as an image."));
      img.src = url;
    });
    return { source: img, width: img.naturalWidth, height: img.naturalHeight };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function canvasBlob(canvas: HTMLCanvasElement, type: AllowedImageType): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) => {
        // Some browsers silently fall back to PNG for WebP; that is
        // fine, the blob's real type is what we declare and upload.
        // But a null blob, or a downgrade to some other type, gets
        // one retry as PNG instead of failing the upload.
        if (type !== "image/png" && (!blob || (blob.type !== type && blob.type !== "image/png"))) {
          canvas.toBlob(resolve, "image/png");
        } else {
          resolve(blob);
        }
      },
      type,
      0.9
    );
  });
}
