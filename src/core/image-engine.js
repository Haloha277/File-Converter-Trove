import { safeBaseName } from './file-utils.js';

const MIME = { png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg', webp:'image/webp', avif:'image/avif' };

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Gambar tidak dapat dibaca. Format mungkin tidak didukung browser.')); };
    image.src = url;
  });
}

function canvasBlob(canvas, mime, quality) {
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (!blob) return reject(new Error('Browser gagal membuat file output.'));
    if (blob.type !== mime) return reject(new Error('Browser tidak menyediakan encoder ' + mime + '. Pilih format PNG, JPG, atau WebP yang didukung perangkat.'));
    resolve(blob);
  }, mime, quality));
}

export async function convertImage(file, options = {}) {
  const image = await loadImage(file);
  const rotation = ((Number(options.rotate) || 0) % 360 + 360) % 360;
  const swap = rotation === 90 || rotation === 270;
  const sourceWidth = image.naturalWidth || image.width;
  const sourceHeight = image.naturalHeight || image.height;
  const maxWidth = Number(options.width) > 0 ? Number(options.width) : (swap ? sourceHeight : sourceWidth);
  const maxHeight = Number(options.height) > 0 ? Number(options.height) : (swap ? sourceWidth : sourceHeight);
  const orientedWidth = swap ? sourceHeight : sourceWidth;
  const orientedHeight = swap ? sourceWidth : sourceHeight;
  const scale = Math.min(1, maxWidth / orientedWidth, maxHeight / orientedHeight);
  const width = Math.max(1, Math.round(orientedWidth * scale));
  const height = Math.max(1, Math.round(orientedHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const format = options.format || 'png';
  const mime = MIME[format];
  if (!mime) throw new Error('Format output belum didukung.');
  const context = canvas.getContext('2d', { alpha: format !== 'jpg' && format !== 'jpeg' });
  if (!context) throw new Error('Canvas tidak tersedia pada browser ini.');
  if (format === 'jpg' || format === 'jpeg') { context.fillStyle = '#fff'; context.fillRect(0, 0, width, height); }
  context.save();
  context.translate(width / 2, height / 2);
  context.rotate(rotation * Math.PI / 180);
  context.scale(options.flipX ? -1 : 1, options.flipY ? -1 : 1);
  context.drawImage(image, -sourceWidth * scale / 2, -sourceHeight * scale / 2, sourceWidth * scale, sourceHeight * scale);
  context.restore();
  const quality = Math.min(1, Math.max(0.1, Number(options.quality) || 0.9));
  const blob = await canvasBlob(canvas, mime, quality);
  return { blob, filename: safeBaseName(file.name) + '.' + (format === 'jpeg' ? 'jpg' : format), details: width + ' × ' + height };
}
