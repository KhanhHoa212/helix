const OUTPUT_SIZE = 512;
/** Larger originals are scaled down here; the server still caps uploads at 2 MB. */
export const AVATAR_SOURCE_MAX_BYTES = 15 * 1024 * 1024;
const ACCEPTED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export type AvatarPrepareError = "wrongType" | "tooLarge" | "unreadable";

export class AvatarPrepareFailure extends Error {
  constructor(readonly reason: AvatarPrepareError) {
    super(reason);
    this.name = "AvatarPrepareFailure";
  }
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * Crops the chosen picture to a centred square and re-encodes it at 512×512. Re-drawing through a
 * canvas drops EXIF data (including GPS) before the file leaves the device; the server strips
 * metadata again because a client can be bypassed.
 */
export async function prepareAvatar(
  file: File,
): Promise<{ blob: Blob; fileName: string }> {
  if (!ACCEPTED_TYPES.has(file.type))
    throw new AvatarPrepareFailure("wrongType");
  if (file.size > AVATAR_SOURCE_MAX_BYTES)
    throw new AvatarPrepareFailure("tooLarge");

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new AvatarPrepareFailure("unreadable");
  }

  try {
    const side = Math.min(bitmap.width, bitmap.height);
    if (side < 1) throw new AvatarPrepareFailure("unreadable");
    const size = Math.min(OUTPUT_SIZE, side);
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext("2d");
    if (!context) throw new AvatarPrepareFailure("unreadable");
    context.imageSmoothingQuality = "high";
    // Transparent PNGs would turn black as JPEG.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, size, size);
    context.drawImage(
      bitmap,
      (bitmap.width - side) / 2,
      (bitmap.height - side) / 2,
      side,
      side,
      0,
      0,
      size,
      size,
    );

    // Safari may not encode WebP; it then returns a PNG, so check the real type.
    const webp = await canvasToBlob(canvas, "image/webp", 0.88);
    if (webp && webp.type === "image/webp")
      return { blob: webp, fileName: "avatar.webp" };
    const jpeg = await canvasToBlob(canvas, "image/jpeg", 0.9);
    if (jpeg) return { blob: jpeg, fileName: "avatar.jpg" };
    throw new AvatarPrepareFailure("unreadable");
  } finally {
    bitmap.close();
  }
}
