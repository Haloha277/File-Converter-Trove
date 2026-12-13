import { safeBaseName } from './file-utils.js';

const MIME = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  avif: 'image/avif',
};

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Format gambar tidak dapat dibaca browser ini.')); };
    image.src = url;
  });
}

export async function convertImage(file, options = {}) {
  const image = await loadImage(file);
  const maxWidth = Number(options.width) || image.naturalWidth;
  const maxHeight = Number(options.height) || image.naturalHeight;
  const scale = Math.min(1, maxWidth / image.naturalWidth, maxHeight / image.naturalHeight);
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { alpha: options.format !== 'jpg' && options.format !== 'jpeg' });
  if (!context) throw new Error('Canvas tidak tersedia.');
  if (options.format === 'jpg' || options.format === 'jpeg') {
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
  }
  context.save();
  context.translate(width / 2, height / 2);
  context.rotate((Number(options.rotate) || 0) * Math.PI / 180);
  context.scale(options.flipX ? -1 : 1, options.flipY ? -1 : 1);
  context.drawImage(image, -width / 2, -height / 2, width, height);
  context.restore();
  const format = options.format || 'png';
  const mime = MIME[format];
  if (!mime) throw new Error('Format output belum didukung browser. Pilih PNG, JPG, atau WebP.');
  const blob = await new Promise(resolve => canvas.toBlob(resolve, mime, Math.min(1, Math.max(0.1, Number(options.quality) || 0.9))));
  if (!blob || blob.type !== mime) throw new Error('Browser tidak mendukung encoder ' + format.toUpperCase() + '.');
  return { blob, filename: safeBaseName(file.name) + '.' + (format === 'jpeg' ? 'jpg' : format), details: width + ' × ' + height };
}
