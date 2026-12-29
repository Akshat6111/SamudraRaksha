/** The photo bucket takes files up to 2 MB. */
const LIMIT = 2 * 1024 * 1024;
const STEPS = [
  [1600, 0.8],
  [1280, 0.7],
  [960, 0.6],
];

/**
 * A smaller JPEG of a photo. Drawing it again also leaves out what the camera wrote into the
 * file, such as where it was taken.
 */
export async function shrinkPhoto(file: Blob): Promise<ArrayBuffer> {
  const picture = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    for (const [side, quality] of STEPS) {
      const scale = Math.min(1, side / Math.max(picture.width, picture.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(picture.width * scale);
      canvas.height = Math.round(picture.height * scale);
      canvas.getContext("2d")!.drawImage(picture, 0, 0, canvas.width, canvas.height);
      const jpeg = await new Promise<Blob | null>((done) =>
        canvas.toBlob(done, "image/jpeg", quality),
      );
      if (jpeg && jpeg.size <= LIMIT) return jpeg.arrayBuffer();
    }
  } finally {
    picture.close();
  }
  throw new Error("the photo is too large");
}
