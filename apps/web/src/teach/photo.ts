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
