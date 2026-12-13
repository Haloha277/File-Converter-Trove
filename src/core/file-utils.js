export const MAX_FILE_SIZE = 250 * 1024 * 1024;

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return bytes + ' B';
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index++;
  }
  return value.toFixed(value >= 10 ? 1 : 2) + ' ' + units[index];
}

export function safeBaseName(name) {
  return name.replace(/\\.[^.]+$/, '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 120) || 'converted-file';
}

export function extensionOf(name) {
  return name.includes('.') ? name.split('.').pop().toLowerCase() : '';
}

export function detectCategory(file) {
  if (file.type.startsWith('image/') || /\.(png|jpe?g|webp|avif|bmp|gif|svg|tiff?|heic|heif|ico)$/i.test(file.name)) return 'image';
  if (file.type.startsWith('audio/') || /\.(mp3|wav|flac|ogg|opus|aac|m4a|aiff?|wma)$/i.test(file.name)) return 'audio';
  return 'document';
}

export function validateFile(file) {
  if (!(file instanceof File)) throw new Error('File tidak valid.');
  if (file.size > MAX_FILE_SIZE) throw new Error('Ukuran file melewati batas 250 MB.');
  if (!file.size) throw new Error('File kosong tidak dapat diproses.');
  return true;
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
