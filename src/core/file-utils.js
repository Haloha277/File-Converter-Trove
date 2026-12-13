export const MAX_FILE_SIZE = 250 * 1024 * 1024;

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return bytes + ' B';
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) { value /= 1024; index++; }
  return value.toFixed(value >= 10 ? 1 : 2) + ' ' + units[index];
}

export function safeBaseName(name) {
  const base = String(name || 'converted-file').split(/[\\/]/).pop().replace(/\.[^.]+$/, '');
  return base.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+$/, 'file').slice(0, 120) || 'converted-file';
}

export function extensionOf(name) {
  const base = String(name || '').split(/[\\/]/).pop();
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : '';
}

export function detectCategory(file) {
  const ext = extensionOf(file.name);
  if (file.type?.startsWith('image/') || /^(png|jpe?g|webp|avif|bmp|gif|svg|tiff?|heic|heif|ico)$/.test(ext)) return 'image';
  if (file.type?.startsWith('audio/') || /^(mp3|wav|flac|ogg|opus|aac|m4a|aiff?|wma)$/.test(ext)) return 'audio';
  return 'document';
}

export function validateFile(file) {
  if (!(file instanceof File)) throw new Error('File tidak valid.');
  if (file.size > MAX_FILE_SIZE) throw new Error('Ukuran file melewati batas 250 MB.');
  if (!file.size) throw new Error('File kosong tidak dapat diproses.');
  if (!file.name || file.name.length > 255) throw new Error('Nama file tidak valid.');
  return true;
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = String(filename).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 180) || 'download';
  anchor.rel = 'noopener';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
