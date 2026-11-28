// Makes any image the person chooses into the cover the files carry: square, 800 pixels, JPEG.
import type { KeptCover } from './session';

export const COVER_SIZE = 800;

export async function makeCover(image: Blob): Promise<KeptCover> {
  const source = await createImageBitmap(image);
  const original = { width: source.width, height: source.height };
  const side = Math.min(source.width, source.height);
  const left = (source.width - side) >> 1;
  const top = (source.height - side) >> 1;
  source.close();

  // The square is cut from the centre, and resampled once, by the browser's best filter.
  const square = await createImageBitmap(image, left, top, side, side, {
    resizeWidth: COVER_SIZE,
    resizeHeight: COVER_SIZE,
    resizeQuality: 'high',
  });
  const canvas = document.createElement('canvas');
  canvas.width = COVER_SIZE;
  canvas.height = COVER_SIZE;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser cannot draw the cover.');
  // JPEG has no transparency: what was transparent becomes white.
  context.fillStyle = '#fff';
  context.fillRect(0, 0, COVER_SIZE, COVER_SIZE);
  context.drawImage(square, 0, 0);
  square.close();

  const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.95));
  if (!jpeg) throw new Error('This browser cannot write the cover.');
  return { bytes: new Uint8Array(await jpeg.arrayBuffer()), width: COVER_SIZE, height: COVER_SIZE, original };
}
