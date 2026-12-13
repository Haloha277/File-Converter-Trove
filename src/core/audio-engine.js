import { FFmpeg } from '@ffmpeg/ffmpeg';
import { toBlobURL } from '@ffmpeg/util';
import { safeBaseName } from './file-utils.js';

let ffmpegPromise;
async function getFFmpeg(onProgress) {
  if (!ffmpegPromise) {
    ffmpegPromise = (async () => {
      const ffmpeg = new FFmpeg();
      if (onProgress) ffmpeg.on('progress', ({ progress }) => onProgress(Math.max(0, Math.min(100, Math.round(progress * 100)))));
      const base = 'https://unpkg.com/@ffmpeg/core@0.12.10/dist/umd';
      await ffmpeg.load({
        coreURL: await toBlobURL(base + '/ffmpeg-core.js', 'text/javascript'),
        wasmURL: await toBlobURL(base + '/ffmpeg-core.wasm', 'application/wasm'),
      });
      return ffmpeg;
    })().catch(error => { ffmpegPromise = null; throw error; });
  }
  return ffmpegPromise;
}

export async function convertAudio(file, options = {}, onProgress) {
  const ffmpeg = await getFFmpeg(onProgress);
  const inputName = 'input-' + Date.now() + '.' + (file.name.split('.').pop() || 'bin').replace(/[^a-z0-9]/gi, '');
  const format = options.format || 'mp3';
  const outputName = 'output-' + Date.now() + '.' + format;
  try {
    await ffmpeg.writeFile(inputName, new Uint8Array(await file.arrayBuffer()));
    const args = ['-i', inputName];
    if (options.bitrate) args.push('-b:a', options.bitrate + 'k');
    if (options.sampleRate) args.push('-ar', String(options.sampleRate));
    if (options.channels) args.push('-ac', String(options.channels));
    args.push(outputName);
    await ffmpeg.exec(args);
    const data = await ffmpeg.readFile(outputName);
    const mime = ({ mp3:'audio/mpeg', wav:'audio/wav', flac:'audio/flac', ogg:'audio/ogg', opus:'audio/ogg', aac:'audio/aac', m4a:'audio/mp4', aiff:'audio/aiff' })[format] || 'application/octet-stream';
    return { blob: new Blob([data], { type: mime }), filename: safeBaseName(file.name) + '.' + format, details: 'FFmpeg.wasm' };
  } finally {
    await ffmpeg.deleteFile(inputName).catch(() => {});
    await ffmpeg.deleteFile(outputName).catch(() => {});
  }
}
