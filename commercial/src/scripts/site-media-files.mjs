// Makes a picture or a film ready for the site before it leaves the owner's computer. Every picture is drawn again, which
// makes it small enough for a phone and leaves the camera's notes behind, such as where it was taken.
import { mediaUploadLimits } from '../../../cms/site-media-slots.mjs';

/** Its message is for the owner. */
export class MediaProblem extends Error {}

const megabytes = size => (size / 1024 / 1024).toLocaleString('da-DK', { maximumFractionDigits: 1 }) + ' MB';
const narrowest = 320, phoneWidth = 900;
const written = (canvas, type, quality) => new Promise(resolve => canvas.toBlob(resolve, type, quality));

async function drawn(source, width, height, limit) {
  const scale = Math.min(1, limit / width, 4096 / height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  let blob = await written(canvas, 'image/webp', 0.82);
  // Safari cannot write WebP and gives a PNG instead.
  if (blob?.type !== 'image/webp') blob = await written(canvas, 'image/jpeg', 0.85);
  if (!blob) throw new MediaProblem('Billedet kan ikke læses. Gem det som JPG eller PNG, og prøv igen.');
  return { blob, url: URL.createObjectURL(blob), width: canvas.width, height: canvas.height };
}

async function sizes(source, width, height, limit) {
  if (width < narrowest || height < 16)
    throw new MediaProblem(`Filen er for lille: ${width} × ${height} pixels. Den skal være mindst ${narrowest} pixels bred og 16 pixels høj.`);
  const picture = await drawn(source, width, height, limit);
  if (picture.width <= phoneWidth) return { picture };
  try { return { picture, small: await drawn(source, width, height, phoneWidth) }; }
  catch (error) { URL.revokeObjectURL(picture.url); throw error; }
}

export async function preparePicture(file, limit) {
  let bitmap;
  try { bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch {
    throw new MediaProblem(/hei[cf]/i.test(file.type + file.name)
      ? 'Browseren kan ikke læse HEIC-billeder. Gem billedet som JPG, og prøv igen.'
      : 'Filen kan ikke læses som billede. Vælg et JPG, PNG eller WebP.');
  }
  try { return await sizes(bitmap, bitmap.width, bitmap.height, limit); }
  finally { bitmap.close(); }
}

/** A film keeps its bytes. Its first frame is the picture that stands there until somebody plays it. */
export async function prepareFilm(file, limit) {
  // Some computers do not know the type of an MP4 file. The browser finds out below whether it can play it.
  if (file.type !== 'video/mp4' && (file.type || !/\.mp4$/i.test(file.name))) throw new MediaProblem('Filmen skal være en MP4-fil.');
  if (file.size > mediaUploadLimits['video/mp4'])
    throw new MediaProblem(`Filmen fylder ${megabytes(file.size)}. Den må højst fylde ${megabytes(mediaUploadLimits['video/mp4'])}.`);
  // The bytes are read once, so a file that changes on the disk afterwards cannot spoil the upload.
  let blob;
  try { blob = new Blob([await file.arrayBuffer()], { type: 'video/mp4' }); }
  catch { throw new MediaProblem('Filen kan ikke læses. Vælg den igen.'); }
  const url = URL.createObjectURL(blob), film = document.createElement('video');
  film.muted = film.playsInline = true;
  film.preload = 'auto';
  try {
    await new Promise((resolve, reject) => {
      const late = setTimeout(reject, 20_000);
      film.addEventListener('error', reject);
      film.addEventListener('seeked', () => { clearTimeout(late); resolve(); });
      film.addEventListener('loadeddata', () => { film.currentTime = 0.01; }, { once: true });
      film.src = url;
    });
  } catch {
    URL.revokeObjectURL(url);
    throw new MediaProblem('Filmen kan ikke afspilles i browseren. Gem den som MP4 med H.264, og prøv igen.');
  }
  try { return { ...await sizes(film, film.videoWidth, film.videoHeight, limit), film: { blob, url } }; }
  catch (error) { URL.revokeObjectURL(url); throw error; }
}
