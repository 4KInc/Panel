import { grayFromRgba, photoIssue, photoStats, QUALITY_SIZE, type PhotoIssue } from "@panel/core";

/** Photo input: upright (EXIF orientation applied), longest side 1536 px, JPEG. */
export interface PreparedPhoto {
  readonly blob: Blob;
  readonly base64: string;
  readonly width: number;
  readonly height: number;
}

export const PHOTO_MAX = 1536;

export async function preparePhoto(file: Blob, max = PHOTO_MAX): Promise<PreparedPhoto> {
  // "from-image" applies the EXIF orientation, so a phone photo is upright.
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can't prepare photos.");
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Couldn't read the photo."))),
      "image/jpeg",
      0.85,
    ),
  );
  return { blob, base64: await toBase64(blob), width, height };
}

export async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/**
 * A photo Panel already prepared and saved (upright JPEG, at most 1536 px): its exact bytes, so a
 * re-Teach sends the same image as the first Teach. Anything else is prepared as new.
 */
export async function reusePhoto(saved: Blob, max = PHOTO_MAX): Promise<PreparedPhoto> {
  if (saved.type !== "image/jpeg") return preparePhoto(saved, max);
  const bitmap = await createImageBitmap(saved);
  const { width, height } = bitmap;
  bitmap.close();
  if (Math.max(width, height) > max) return preparePhoto(saved, max);
  return { blob: saved, base64: await toBase64(saved), width, height };
}

/** The part of a saved photo inside `box` (0–1), as a JPEG to send on its own. */
export async function cropPhoto(
  saved: Blob,
  box: { x: number; y: number; w: number; h: number },
): Promise<PreparedPhoto> {
  const bitmap = await createImageBitmap(saved);
  const sx = Math.round(box.x * bitmap.width);
  const sy = Math.round(box.y * bitmap.height);
  const width = Math.max(1, Math.round(box.w * bitmap.width));
  const height = Math.max(1, Math.round(box.h * bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can't prepare photos.");
  ctx.drawImage(bitmap, sx, sy, width, height, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Couldn't read the photo."))),
      "image/jpeg",
      0.9,
    ),
  );
  return { blob, base64: await toBase64(blob), width, height };
}

/** The photo turned `deg` clockwise (a sideways photo made upright), same size limit, JPEG. */
export async function rotatePhoto(
  photo: PreparedPhoto,
  deg: 90 | 180 | 270,
): Promise<PreparedPhoto> {
  const bitmap = await createImageBitmap(photo.blob);
  const side = deg !== 180;
  const width = side ? bitmap.height : bitmap.width;
  const height = side ? bitmap.width : bitmap.height;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can't prepare photos.");
  ctx.translate(width / 2, height / 2);
  ctx.rotate((deg * Math.PI) / 180);
  ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Couldn't read the photo."))),
      "image/jpeg",
      0.9,
    ),
  );
  return { blob, base64: await toBase64(blob), width, height };
}

/**
 * The photo check before a Scan (2b): too dark, a glare, or too blurry to read the labels, on a
 * grayscale copy (longest side 512 px); null when it's fine or the check can't run.
 */
export async function checkPhoto(photo: Blob): Promise<PhotoIssue | null> {
  try {
    const bitmap = await createImageBitmap(photo);
    const scale = Math.min(1, QUALITY_SIZE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(3, Math.round(bitmap.width * scale));
    const height = Math.max(3, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const gray = grayFromRgba(ctx.getImageData(0, 0, width, height).data);
    return photoIssue(photoStats(gray, width, height));
  } catch {
    return null;
  }
}

/** A saved photo's size in pixels. */
export async function photoSize(saved: Blob): Promise<{ width: number; height: number }> {
  const bitmap = await createImageBitmap(saved);
  const size = { width: bitmap.width, height: bitmap.height };
  bitmap.close();
  return size;
}
