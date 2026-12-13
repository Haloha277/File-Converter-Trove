import JSZip from 'jszip';
import { convertImage } from './core/image-engine.js';
import { convertDocument } from './core/document-engine.js';
import { convertAudio } from './core/audio-engine.js';
import { detectCategory, validateFile, formatBytes, downloadBlob, extensionOf } from './core/file-utils.js';
import './styles.css';

const state = { category: 'image', files: [], outputs: [], busy: false, archiveEntries: [] };
const app = document.querySelector('#app');
const formats = {
  image: ['png', 'jpg', 'webp', 'avif'],
  document: ['txt', 'pdf', 'json', 'csv', 'xlsx', 'html'],
  audio: ['mp3', 'wav', 'flac', 'ogg', 'opus', 'm4a', 'aac']
};
const accept = {
  image: '.png,.jpg,.jpeg,.webp,.avif,.bmp,.gif,.svg,.tif,.tiff,.heic,.heif,.ico',
  document: '.txt,.md,.pdf,.docx,.csv,.tsv,.xlsx,.xls,.json,.xml,.yaml,.yml,.html,.rtf',
  audio: '.mp3,.wav,.flac,.ogg,.opus,.aac,.m4a,.aiff,.aif,.wma',
};

function icon(name) {
  const paths = {
    image: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
    document: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8"/>',
    audio: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
    upload: '<path d="M12 16V4m-5 5 5-5 5 5"/><path d="M20 16.5v3A1.5 1.5 0 0 1 18.5 21h-13A1.5 1.5 0 0 1 4 19.5v-3"/>',
    arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
    shield: '<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/>',
    close: '<path d="m18 6-12 12M6 6l12 12"/>',
    download: '<path d="M12 3v12m-5-5 5 5 5-5"/><path d="M5 20h14"/>',
    zip: '<path d="M4 4h16v16H4z"/><path d="M12 4v3m0 2v2m0 2v3m-2 0h4"/>'
  };
  return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + (paths[name] || '') + '</svg>';
}

function render() {
  app.innerHTML = `
    <div class="shell">
      <header class="topbar">
        <a class="brand" href="#" aria-label="Trove home"><span class="brand-mark">T</span><span>TROVE<span class="brand-muted"> / TOOLS</span></span></a>
        <div class="topbar-right"><span class="local-pill">${icon('shield')} LOCAL-FIRST</span><span class="version">FILE CONVERTER · 01</span></div>
      </header>
      <main>
        <section class="hero">
          <div class="eyebrow"><span class="eyebrow-line"></span> TROVE UTILITY / FILE SYSTEM</div>
          <h1>Make files<br/><span>work for you.</span></h1>
          <p class="hero-copy">Convert, organize, and optimize your files in one place. Your files stay on your device by default.</p>
        </section>
        <section class="workspace">
          <div class="tabs" role="tablist" aria-label="File category">
            ${['image','document','audio'].map(key => `<button class="tab ${state.category===key?'active':''}" data-category="${key}" role="tab" aria-selected="${state.category===key}">${icon(key)}<span>${key[0].toUpperCase()+key.slice(1)}</span></button>`).join('')}
          </div>
          <div class="work-card">
            <div class="section-heading"><div><span class="step">01 / INPUT</span><h2>Add your files</h2></div><span class="file-limit">MAX 250 MB / FILE</span></div>
            <label class="dropzone" id="dropzone">
              <input id="file-input" type="file" multiple accept="${accept[state.category]},.zip" ${state.busy?'disabled':''}/>
              <span class="upload-icon">${icon('upload')}</span>
              <strong>Drop files here or <u>browse</u></strong>
              <small>Choose ${state.category} files · Multiple files supported</small>
            </label>
            ${state.files.length ? `<div class="file-list"><div class="list-head"><span>SELECTED FILES · ${state.files.length}</span><button class="text-button" id="clear-files">Clear all</button></div>${state.files.map((file,i)=>`<div class="file-row"><span class="file-type">${extensionOf(file.name).slice(0,4).toUpperCase()||'FILE'}</span><span class="file-name"><b>${escapeHtml(file.name)}</b><small>${formatBytes(file.size)}</small></span><button class="remove-file" data-remove="${i}" aria-label="Remove ${escapeHtml(file.name)}">${icon('close')}</button></div>`).join('')}</div>` : ''}
            <div class="section-heading output-heading"><div><span class="step">02 / OUTPUT</span><h2>Conversion settings</h2></div></div>
            <div class="settings-grid">
              <label class="field"><span>Convert to</span><select id="format">${formats[state.category].map(f=>`<option value="${f}">${f.toUpperCase()}</option>`).join('')}</select></label>
              ${state.category==='image' ? `<label class="field"><span>Quality <b id="quality-value">90%</b></span><input id="quality" type="range" min="10" max="100" value="90"/></label><label class="field"><span>Max width (px)</span><input id="width" type="number" min="1" max="12000" placeholder="Original"/></label><label class="field"><span>Max height (px)</span><input id="height" type="number" min="1" max="12000" placeholder="Original"/></label>` : ''}
              ${state.category==='audio' ? `<label class="field"><span>Bitrate</span><select id="bitrate"><option value="">Auto</option><option>96</option><option>128</option><option selected>192</option><option>256</option><option>320</option></select></label><label class="field"><span>Sample rate</span><select id="sample-rate"><option value="">Original</option><option value="22050">22.05 kHz</option><option value="44100">44.1 kHz</option><option value="48000">48 kHz</option><option value="96000">96 kHz</option></select></label><label class="field"><span>Channels</span><select id="channels"><option value="">Original</option><option value="1">Mono</option><option value="2">Stereo</option></select></label>` : ''}
              ${state.category==='document' ? `<p class="format-note">Available conversions depend on the input format. Unsupported pairs are rejected with a clear explanation.</p>` : ''}
            </div>
            <button class="convert-button" id="convert" ${!state.files.length||state.busy?'disabled':''}><span>${state.busy?'Converting…':'Convert files'}</span>${icon('arrow')}</button>
            <div class="privacy-note">${icon('shield')} <span><b>Private by design.</b> Conversion runs locally in your browser. Audio conversion loads FFmpeg.wasm on first use; no file is uploaded to a server.</span></div>
          </div>
          ${state.outputs.length ? `<section class="results"><div class="section-heading"><div><span class="step">03 / COMPLETE</span><h2>Your converted files</h2></div><button class="text-button" id="download-all">Download all</button></div>${state.outputs.map((out,i)=>`<div class="result-row"><span class="result-check">✓</span><span class="file-name"><b>${escapeHtml(out.filename)}</b><small>${out.details||formatBytes(out.blob.size)} · ${formatBytes(out.blob.size)}</small></span><button class="download-button" data-download="${i}" aria-label="Download ${escapeHtml(out.filename)}">${icon('download')}</button></div>`).join('')}</section>` : ''}
          <section class="bottom-info"><div><span class="step">BUILT FOR EVERYDAY WORK</span><p>Images. Documents. Audio.<br/>One focused workspace.</p></div><span class="bottom-symbol">T.</span></section>
        </section>
      </main>
      <footer><span>© TROVE TOOLS</span><span>LOCAL-FIRST FILE PROCESSING</span></footer>
    </div>`;
  bind();
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
}

function bind() {
  document.querySelectorAll('[data-category]').forEach(button => button.addEventListener('click', () => {
    if (state.busy) return;
    state.category = button.dataset.category;
    state.files = [];
    state.outputs = [];
    render();
  }));
  const input = document.querySelector('#file-input');
  input.addEventListener('change', () => addFiles([...input.files]));
  const dropzone = document.querySelector('#dropzone');
  ['dragenter','dragover'].forEach(type => dropzone.addEventListener(type, event => { event.preventDefault(); dropzone.classList.add('dragging'); }));
  ['dragleave','drop'].forEach(type => dropzone.addEventListener(type, event => { event.preventDefault(); dropzone.classList.remove('dragging'); }));
  dropzone.addEventListener('drop', event => addFiles([...event.dataTransfer.files]));
  document.querySelector('#clear-files')?.addEventListener('click', () => { state.files=[]; state.outputs=[]; render(); });
  document.querySelectorAll('[data-remove]').forEach(button => button.addEventListener('click', () => { state.files.splice(Number(button.dataset.remove),1); render(); }));
  document.querySelector('#quality')?.addEventListener('input', event => { document.querySelector('#quality-value').textContent=event.target.value+'%'; });
  document.querySelector('#convert')?.addEventListener('click', convertAll);
  document.querySelectorAll('[data-download]').forEach(button => button.addEventListener('click', () => {
    const out=state.outputs[Number(button.dataset.download)]; if(out) downloadBlob(out.blob,out.filename);
  }));
  document.querySelector('#download-all')?.addEventListener('click', downloadAll);
}

function addFiles(files) {
  for (const file of files) {
    try {
      validateFile(file);
      if (file.name.toLowerCase().endsWith('.zip')) {
        state.files.push(file);
      } else if (detectCategory(file) === state.category) {
        if (!state.files.some(existing => existing.name===file.name && existing.size===file.size)) state.files.push(file);
      }
    } catch (error) { showToast(error.message); }
  }
  state.outputs=[];
  render();
}

async function convertAll() {
  if (!state.files.length || state.busy) return;
  state.busy=true;
  state.outputs=[];
  render();
  const format=document.querySelector('#format').value;
  const options={format};
  if (state.category==='image') Object.assign(options,{quality:Number(document.querySelector('#quality').value)/100,width:document.querySelector('#width').value,height:document.querySelector('#height').value});
  if (state.category==='audio') Object.assign(options,{bitrate:document.querySelector('#bitrate').value,sampleRate:document.querySelector('#sample-rate').value,channels:document.querySelector('#channels').value});
  const results=[];
  for (const file of state.files) {
    try {
      if (file.name.toLowerCase().endsWith('.zip')) {
        const zip=await JSZip.loadAsync(file,{checkCRC32:true});
        for (const [path,entry] of Object.entries(zip.files)) {
          if (entry.dir || path.startsWith('__MACOSX/')) continue;
          const extracted=await entry.async('blob');
          const nested=new File([extracted],path.split('/').pop(),{type:extracted.type});
          const category=detectCategory(nested);
          if (category!==state.category) continue;
          const converted=await runConversion(nested,options);
          results.push(converted);
        }
      } else {
        results.push(await runConversion(file,options));
      }
    } catch(error) {
      results.push({error:error.message,filename:file.name});
    }
    state.outputs=results.filter(item=>item.blob);
    render();
    state.busy=true;
  }
  state.busy=false;
  state.outputs=results.filter(item=>item.blob);
  render();
  const failures=results.filter(item=>item.error);
  if(failures.length) showToast(failures.length+' file tidak berhasil dikonversi. Periksa status hasil.');
}

async function runConversion(file, options) {
  const category=state.category;
  if(category==='image') return await convertImage(file,options);
  if(category==='document') return await convertDocument(file,options);
  if(category==='audio') return await convertAudio(file,options);
  throw new Error('Kategori tidak dikenal.');
}

async function downloadAll() {
  const zip=new JSZip();
  state.outputs.forEach((out,i)=>zip.file(out.filename.replace(/^(?=.*$)/,i+'-'),out.blob));
  const blob=await zip.generateAsync({type:'blob',compression:'DEFLATE'});
  downloadBlob(blob,'trove-converted-files.zip');
}

let toastTimer;
function showToast(message) {
  let toast=document.querySelector('.toast');
  if(!toast){toast=document.createElement('div');toast.className='toast';document.body.append(toast);}
  toast.textContent=message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>toast.classList.remove('show'),3600);
}

render();
