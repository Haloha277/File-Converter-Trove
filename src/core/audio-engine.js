import { FFmpeg } from '@ffmpeg/ffmpeg';
import { toBlobURL } from '@ffmpeg/util';
import { safeBaseName } from './file-utils.js';

let ffmpegPromise;
let progressHandlerInstalled = false;
let activeProgress = null;
let runId = 0;

async function getFFmpeg() {
  if (!ffmpegPromise) {
    ffmpegPromise = (async () => {
      const ffmpeg = new FFmpeg();
      if (!progressHandlerInstalled) {
        ffmpeg.on('progress', ({ progress }) => {
          if (activeProgress) activeProgress(Math.max(0,Math.min(100,Math.round(progress*100))));
        });
        progressHandlerInstalled = true;
      }
      const base = 'https://unpkg.com/@ffmpeg/core@0.12.10/dist/umd';
      await ffmpeg.load({
        coreURL: await toBlobURL(base + '/ffmpeg-core.js','text/javascript'),
        wasmURL: await toBlobURL(base + '/ffmpeg-core.wasm','application/wasm')
      });
      return ffmpeg;
    })().catch(error => { ffmpegPromise=null; progressHandlerInstalled=false; throw error; });
  }
  return ffmpegPromise;
}

const MIME = {
  mp3:'audio/mpeg', wav:'audio/wav', flac:'audio/flac', ogg:'audio/ogg',
  opus:'audio/ogg', aac:'audio/aac', m4a:'audio/mp4', aiff:'audio/aiff'
};

export async function convertAudio(file, options = {}, onProgress, signal) {
  if (signal?.aborted) throw new DOMException('Konversi dibatalkan.','AbortError');
  const ffmpeg = await getFFmpeg();
  if (signal?.aborted) throw new DOMException('Konversi dibatalkan.','AbortError');
  const id = ++runId;
  const ext = String(file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g,'');
  const inputName = 'input-' + id + '.' + (ext || 'bin');
  const format = options.format || 'mp3';
  if (!MIME[format]) throw new Error('Format audio output tidak didukung.');
  const outputName = 'output-' + id + '.' + format;
  let aborted = false;
  const abort = () => {
    aborted = true;
    ffmpeg.terminate();
    ffmpegPromise = null;
    progressHandlerInstalled = false;
  };
  signal?.addEventListener('abort',abort,{once:true});
  activeProgress = onProgress || null;
  try {
    await ffmpeg.writeFile(inputName,new Uint8Array(await file.arrayBuffer()));
    if (signal?.aborted) throw new DOMException('Konversi dibatalkan.','AbortError');
    const args = ['-i',inputName,'-vn'];
    if (options.bitrate) args.push('-b:a',String(options.bitrate)+'k');
    if (options.sampleRate) args.push('-ar',String(options.sampleRate));
    if (options.channels) args.push('-ac',String(options.channels));
    args.push(outputName);
    const exitCode = await ffmpeg.exec(args);
    if (exitCode !== 0) throw new Error('FFmpeg gagal mengonversi audio. Codec mungkin tidak tersedia pada runtime ini.');
    if (signal?.aborted || aborted) throw new DOMException('Konversi dibatalkan.','AbortError');
    const data = await ffmpeg.readFile(outputName);
    if (!data?.length) throw new Error('FFmpeg menghasilkan file kosong.');
    return {blob:new Blob([data],{type:MIME[format]}),filename:safeBaseName(file.name)+'.'+format,details:'FFmpeg.wasm'};
  } catch (error) {
    if (signal?.aborted || aborted) throw new DOMException('Konversi dibatalkan.','AbortError');
    const message = String(error?.message || error);
    if (/unknown encoder|not found|invalid argument/i.test(message)) throw new Error('Codec untuk ' + format.toUpperCase() + ' tidak tersedia pada build FFmpeg ini.');
    throw error;
  } finally {
    signal?.removeEventListener('abort',abort);
    activeProgress = null;
    if (!aborted && ffmpegPromise) {
      await ffmpeg.deleteFile(inputName).catch(()=>{});
      await ffmpeg.deleteFile(outputName).catch(()=>{});
    }
  }
}
