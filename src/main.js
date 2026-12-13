import JSZip from 'jszip';
import { convertImage } from './core/image-engine.js';
import { convertDocument, getDocumentTargets } from './core/document-engine.js';
import { convertAudio } from './core/audio-engine.js';
import { convertOfficeRemote, isOfficeFallbackAvailable, requiresRemoteOfficePdf } from './core/remote-engine.js';
import { detectCategory, validateFile, formatBytes, downloadBlob, extensionOf, safeBaseName } from './core/file-utils.js';
import './styles.css';

const state = { category:'image', queue:[], busy:false, cancelController:null, cancelled:false, remoteConsent:false };
const app = document.querySelector('#app');
const MAX_QUEUE = 20;
const MAX_ARCHIVE_FILES = 200;
const MAX_ARCHIVE_TOTAL = 500 * 1024 * 1024;
const MAX_ARCHIVE_ENTRY = 150 * 1024 * 1024;

const formats = {
  image:['png','jpg','webp','avif'],
  document:['txt','pdf','json','csv','xlsx','html','md'],
  audio:['mp3','wav','flac','ogg','opus','m4a','aac','aiff']
};
const accept = {
  image:'.png,.jpg,.jpeg,.webp,.avif,.bmp,.gif,.svg,.tif,.tiff,.heic,.heif,.ico',
  document:'.txt,.md,.pdf,.docx,.csv,.tsv,.xlsx,.xls,.json,.xml,.yaml,.yml,.html,.rtf',
  audio:'.mp3,.wav,.flac,.ogg,.opus,.aac,.m4a,.aiff,.aif,.wma'
};

function icon(name) {
  const paths = {
    image:'<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
    document:'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8"/>',
    audio:'<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
    upload:'<path d="M12 16V4m-5 5 5-5 5 5"/><path d="M20 16.5v3A1.5 1.5 0 0 1 18.5 21h-13A1.5 1.5 0 0 1 4 19.5v-3"/>',
    arrow:'<path d="M5 12h14m-6-6 6 6-6 6"/>',
    shield:'<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/>',
    close:'<path d="m18 6-12 12M6 6l12 12"/>',
    download:'<path d="M12 3v12m-5-5 5 5 5-5"/><path d="M5 20h14"/>',
    zip:'<path d="M4 4h16v16H4z"/><path d="M12 4v3m0 2v2m0 2v3m-2 0h4"/>',
    stop:'<rect x="5" y="5" width="14" height="14" rx="2"/>'
  };
  return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+(paths[name]||'')+'</svg>';
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
}
function targetsForQueue() {
  if (!state.queue.length) return formats[state.category];
  if (state.category==='image') return formats.image;
  if (state.category==='audio') return formats.audio;
  const candidates = state.queue.filter(item=>!item.isZip).map(item=>getDocumentTargets(item.file,isOfficeFallbackAvailable));
  if (!candidates.length) return formats.document;
  return formats.document.filter(format=>candidates.every(targets=>targets.includes(format)));
}
function statusLabel(item) {
  return ({queued:'Menunggu',processing:'Memproses',success:'Selesai',error:'Gagal',cancelled:'Dibatalkan'})[item.status] || item.status;
}
function render() {
  const targets=targetsForQueue();
  const chosenFormat=targets.includes(state.selectedFormat)?state.selectedFormat:(targets[0]||'');
  state.selectedFormat=chosenFormat;
  const done=state.queue.filter(item=>['success','error','cancelled'].includes(item.status)).length;
  const success=state.queue.filter(item=>item.status==='success').length;
  const queueMarkup=state.queue.length? `
    <div class="file-list">
      <div class="list-head"><span>QUEUE · ${state.queue.length} FILE</span><div class="queue-actions"><button class="text-button" id="clear-queue" ${state.busy?'disabled':''}>Clear all</button></div></div>
      ${state.queue.map((item,index)=>`
        <div class="queue-row">
          <span class="file-type">${item.isZip?'ZIP':escapeHtml(extensionOf(item.file.name).slice(0,4).toUpperCase()||'FILE')}</span>
          <span class="file-name"><b>${escapeHtml(item.file.name)}</b><small>${formatBytes(item.file.size)} · ${statusLabel(item)}</small>
          ${item.status==='processing'?'<span class="progress-track"><i style="width:'+Math.max(3,item.progress||0)+'%"></i></span>':''}
          ${item.status==='error'?'<small class="error-text">'+escapeHtml(item.error||'Konversi gagal')+'</small>':''}
          ${item.status==='success'?'<small class="success-text">'+escapeHtml(item.result.details||formatBytes(item.result.blob.size))+' · '+formatBytes(item.result.blob.size)+'</small>':''}</span>
          ${item.status==='success'?'<button class="download-button" data-download="'+index+'" aria-label="Download '+escapeHtml(item.result.filename)+'">'+icon('download')+'</button>':''}
          ${!state.busy&&item.status!=='processing'?'<button class="remove-file" data-remove="'+index+'" aria-label="Remove file">'+icon('close')+'</button>':''}
        </div>`).join('')}
    </div>`:'';
  const outputFormats=targets.length?targets.map(format=>'<option value="'+format+'" '+(chosenFormat===format?'selected':'')+'>'+format.toUpperCase()+'</option>').join(''):'<option value="">No compatible conversion</option>';
  const needsRemoteConsent=isOfficeFallbackAvailable&&state.category==='document'&&chosenFormat==='pdf'&&state.queue.some(item=>item.isZip||requiresRemoteOfficePdf(item.file));
  const showRemoteConsent=isOfficeFallbackAvailable&&state.category==='document'&&(state.queue.some(item=>item.isZip||requiresRemoteOfficePdf(item.file)));
  app.innerHTML=`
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
            ${['image','document','audio'].map(key=>'<button class="tab '+(state.category===key?'active':'')+'" data-category="'+key+'" role="tab" aria-selected="'+(state.category===key)+'">'+icon(key)+'<span>'+key[0].toUpperCase()+key.slice(1)+'</span></button>').join('')}
          </div>
          <div class="work-card">
            <div class="section-heading"><div><span class="step">01 / INPUT</span><h2>Add your files</h2></div><span class="file-limit">MAX 250 MB / FILE</span></div>
            <label class="dropzone" id="dropzone">
              <input id="file-input" type="file" multiple accept="${accept[state.category]},.zip" ${state.busy?'disabled':''}/>
              <span class="upload-icon">${icon('upload')}</span><strong>Drop files here or <u>browse</u></strong>
              <small>Choose ${state.category} files · ZIP archives accepted · Up to ${MAX_QUEUE} files</small>
            </label>
            ${queueMarkup}
            <div class="section-heading output-heading"><div><span class="step">02 / OUTPUT</span><h2>Conversion settings</h2></div></div>
            <div class="settings-grid">
              <label class="field"><span>Convert to</span><select id="format" ${!targets.length||state.busy?'disabled':''}>${outputFormats}</select></label>
              ${state.category==='image'?`
                <label class="field"><span>Quality <b id="quality-value">${state.quality||90}%</b></span><input id="quality" type="range" min="10" max="100" value="${state.quality||90}" ${state.busy?'disabled':''}/></label>
                <label class="field"><span>Max width (px)</span><input id="width" type="number" min="1" max="12000" placeholder="Original" value="${state.width||''}" ${state.busy?'disabled':''}/></label>
                <label class="field"><span>Max height (px)</span><input id="height" type="number" min="1" max="12000" placeholder="Original" value="${state.height||''}" ${state.busy?'disabled':''}/></label>
                <label class="field"><span>Rotation</span><select id="rotate" ${state.busy?'disabled':''}><option value="0">0°</option><option value="90">90° clockwise</option><option value="180">180°</option><option value="270">90° counter-clockwise</option></select></label>
                <label class="field check-field"><span>Flip image</span><span class="check-options"><label><input id="flip-x" type="checkbox" ${state.flipX?'checked':''} ${state.busy?'disabled':''}/> Horizontal</label><label><input id="flip-y" type="checkbox" ${state.flipY?'checked':''} ${state.busy?'disabled':''}/> Vertical</label></span></label>
              `:''}
              ${state.category==='audio'? `
                <label class="field"><span>Bitrate</span><select id="bitrate" ${state.busy?'disabled':''}><option value="">Auto</option><option value="96">96 kbps</option><option value="128">128 kbps</option><option value="192" selected>192 kbps</option><option value="256">256 kbps</option><option value="320">320 kbps</option></select></label>
                <label class="field"><span>Sample rate</span><select id="sample-rate" ${state.busy?'disabled':''}><option value="">Original</option><option value="22050">22.05 kHz</option><option value="44100">44.1 kHz</option><option value="48000">48 kHz</option><option value="96000">96 kHz</option></select></label>
                <label class="field"><span>Channels</span><select id="channels" ${state.busy?'disabled':''}><option value="">Original</option><option value="1">Mono</option><option value="2">Stereo</option></select></label>
              `:''}
              ${state.category==='document'?'<p class="format-note">Format output otomatis dibatasi pada kombinasi yang didukung untuk semua file terpilih. PDF scan/OCR belum tersedia.</p>':''}
            </div>
            ${showRemoteConsent?'<label class="remote-consent"><input id="remote-consent" type="checkbox" '+(state.remoteConsent?'checked':'')+' '+(state.busy?'disabled':'')+'/><span><b>Izinkan pemrosesan server untuk dokumen yang memerlukannya.</b><small>File terkait akan diunggah hanya setelah persetujuan ini. Maksimal 30 MB; file sementara dihapus setelah konversi.</small></span></label>':''}
            <div class="action-row">
              <button class="convert-button" id="convert" ${!state.queue.some(item=>item.status==='queued')||state.busy||!targets.length||(needsRemoteConsent&&!state.remoteConsent)?'disabled':''}><span>Convert files</span>${icon('arrow')}</button>
              ${state.busy?'<button class="cancel-button" id="cancel">'+icon('stop')+' Cancel</button>':''}
            </div>
            ${state.busy?'<div class="overall-progress"><div class="progress-meta"><span>PROCESSING '+done+' / '+state.queue.length+'</span><b>'+Math.round(done/state.queue.length*100)+'%</b></div><div class="progress-track"><i style="width:'+Math.round(done/state.queue.length*100)+'%"></i></div></div>':''}
            ${state.queue.some(item=>item.status==='success')?'<button class="download-all" id="download-all">'+icon('zip')+' Download successful files as ZIP ('+success+')</button>':''}
            <div class="privacy-note">${icon('shield')} <span><b>Private by design.</b> Conversion runs locally in your browser. Audio loads the FFmpeg WebAssembly runtime on first use; your files are not uploaded to a Trove server.</span></div>
          </div>
          <section class="bottom-info"><div><span class="step">BUILT FOR EVERYDAY WORK</span><p>Images. Documents. Audio.<br/>One focused workspace.</p></div><span class="bottom-symbol">T.</span></section>
        </section>
      </main>
      <footer><span>© TROVE TOOLS</span><span>LOCAL-FIRST FILE PROCESSING</span></footer>
    </div>`;
  bind();
}
function bind() {
  document.querySelectorAll('[data-category]').forEach(button=>button.addEventListener('click',()=>{
    if(state.busy)return;
    state.category=button.dataset.category;state.queue=[];state.selectedFormat=null;state.remoteConsent=false;render();
  }));
  const input=document.querySelector('#file-input');
  input.addEventListener('change',()=>addFiles([...input.files]));
  const dropzone=document.querySelector('#dropzone');
  ['dragenter','dragover'].forEach(type=>dropzone.addEventListener(type,event=>{event.preventDefault();dropzone.classList.add('dragging');}));
  ['dragleave','drop'].forEach(type=>dropzone.addEventListener(type,event=>{event.preventDefault();dropzone.classList.remove('dragging');}));
  dropzone.addEventListener('drop',event=>addFiles([...event.dataTransfer.files]));
  document.querySelector('#clear-queue')?.addEventListener('click',()=>{if(!state.busy){state.queue=[];render();}});
  document.querySelectorAll('[data-remove]').forEach(button=>button.addEventListener('click',()=>{state.queue.splice(Number(button.dataset.remove),1);render();}));
  document.querySelector('#quality')?.addEventListener('input',event=>{state.quality=Number(event.target.value);document.querySelector('#quality-value').textContent=state.quality+'%';});
  document.querySelector('#width')?.addEventListener('input',event=>state.width=event.target.value);
  document.querySelector('#height')?.addEventListener('input',event=>state.height=event.target.value);
  document.querySelector('#flip-x')?.addEventListener('change',event=>state.flipX=event.target.checked);
  document.querySelector('#flip-y')?.addEventListener('change',event=>state.flipY=event.target.checked);
  document.querySelector('#format')?.addEventListener('change',event=>{state.selectedFormat=event.target.value;render();});
  document.querySelector('#remote-consent')?.addEventListener('change',event=>{state.remoteConsent=event.target.checked;render();});
  document.querySelector('#convert')?.addEventListener('click',processQueue);
  document.querySelector('#cancel')?.addEventListener('click',()=>{state.cancelled=true;state.cancelController?.abort();});
  document.querySelectorAll('[data-download]').forEach(button=>button.addEventListener('click',()=>{const item=state.queue[Number(button.dataset.download)];if(item?.result)downloadBlob(item.result.blob,item.result.filename);}));
  document.querySelector('#download-all')?.addEventListener('click',downloadAll);
}
function addFiles(files) {
  if(state.busy)return;
  state.remoteConsent=false;
  for(const file of files) {
    try {
      validateFile(file);
      const isZip=extensionOf(file.name)==='zip';
      if(!isZip&&detectCategory(file)!==state.category){showToast(file.name+' bukan file kategori '+state.category+'.');continue;}
      if(state.queue.length>=MAX_QUEUE){showToast('Maksimal '+MAX_QUEUE+' file per batch.');break;}
      if(state.queue.some(item=>item.file.name===file.name&&item.file.size===file.size&&item.file.lastModified===file.lastModified))continue;
      state.queue.push({file,isZip,status:'queued',progress:0,result:null,error:null});
    } catch(error){showToast(error.message);}
  }
  state.selectedFormat=null;
  render();
}
async function convertZip(file,options,signal) {
  const zip=await JSZip.loadAsync(file);
  const entries=Object.entries(zip.files).filter(([path,entry])=>!entry.dir&&!path.startsWith('__MACOSX/')&&!path.split('/').pop().startsWith('.'));
  if(entries.length>MAX_ARCHIVE_FILES)throw new Error('Arsip berisi terlalu banyak file (maksimal '+MAX_ARCHIVE_FILES+').');
  let total=0;
  const outputZip=new JSZip();
  let convertedCount=0;
  const usedNames=new Set();
  for(const [path,entry] of entries) {
    if(signal.aborted)throw new DOMException('Konversi dibatalkan.','AbortError');
    if(extensionOf(path)==='zip')continue;
    const meta=entry._data||{};
    const size=Number(meta.uncompressedSize)||0;
    const compressed=Number(meta.compressedSize)||0;
    if(size>MAX_ARCHIVE_ENTRY)throw new Error('Arsip berisi file yang melebihi batas 150 MB.');
    if(compressed>0&&size/compressed>1000)throw new Error('Arsip memiliki rasio kompresi tidak aman.');
    total+=size;
    if(total>MAX_ARCHIVE_TOTAL)throw new Error('Total hasil ekstraksi ZIP melebihi batas 500 MB.');
    const bytes=await entry.async('uint8array');
    const filename=path.split('/').pop();
    const nested=new File([bytes],filename,{type:''});
    if(detectCategory(nested)!==state.category)continue;
    try {
      const converted=await runConversion(nested,options,signal);
      const dot=converted.filename.lastIndexOf('.');
      const base=dot>0?converted.filename.slice(0,dot):converted.filename;
      const ext=dot>0?converted.filename.slice(dot):'';
      let uniqueName=converted.filename, suffix=2;
      while(usedNames.has(uniqueName.toLowerCase()))uniqueName=base+'-'+(suffix++)+ext;
      usedNames.add(uniqueName.toLowerCase());
      outputZip.file(uniqueName,converted.blob);
      convertedCount++;
    } catch(error) {
      if(error.name==='AbortError')throw error;
    }
  }
  if(!convertedCount)throw new Error('Tidak ada file yang kompatibel dengan kategori dan format output yang dipilih.');
  const blob=await outputZip.generateAsync({type:'blob',compression:'DEFLATE',compressionOptions:{level:5}});
  return {blob,filename:safeBaseName(file.name)+'-converted.zip',details:convertedCount+' file berhasil dikonversi dari arsip'};
}
async function runConversion(file,options,signal,onProgress) {
  if(signal.aborted)throw new DOMException('Konversi dibatalkan.','AbortError');
  if(state.category==='image')return convertImage(file,options);
  if(state.category==='document'){
    if(options.format==='pdf'&&requiresRemoteOfficePdf(file)){
      if(!state.remoteConsent)throw new Error('Persetujuan upload ke server belum diberikan.');
      return convertOfficeRemote(file,signal);
    }
    return convertDocument(file,options);
  }
  if(state.category==='audio')return convertAudio(file,options,onProgress,signal);
  throw new Error('Kategori tidak dikenal.');
}
async function processQueue() {
  if(state.busy||!state.queue.some(item=>item.status==='queued'))return;
  const format=document.querySelector('#format')?.value;
  if(!format){showToast('Tidak ada format output yang kompatibel.');return;}
  const options={format};
  if(state.category==='image')Object.assign(options,{quality:Number(state.quality||90)/100,width:state.width,height:state.height,rotate:Number(document.querySelector('#rotate')?.value||0),flipX:!!state.flipX,flipY:!!state.flipY});
  if(state.category==='audio')Object.assign(options,{bitrate:document.querySelector('#bitrate')?.value,sampleRate:document.querySelector('#sample-rate')?.value,channels:document.querySelector('#channels')?.value});
  state.busy=true;state.cancelled=false;state.cancelController=new AbortController();render();
  const signal=state.cancelController.signal;
  for(const item of state.queue) {
    if(item.status!=='queued')continue;
    if(signal.aborted){item.status='cancelled';continue;}
    item.status='processing';item.progress=0;render();
    try {
      let lastProgressPaint=0;
      const progress=value=>{item.progress=value;const now=Date.now();if(now-lastProgressPaint>250){lastProgressPaint=now;render();}};
      let result;
      if(item.isZip)result=await convertZip(item.file,options,signal);
      else result=await runConversion(item.file,options,signal,value=>{progress(value);});
      if(signal.aborted)throw new DOMException('Konversi dibatalkan.','AbortError');
      item.result=result;item.status='success';item.progress=100;
    } catch(error) {
      if(error.name==='AbortError'||signal.aborted){item.status='cancelled';item.error='Dibatalkan';}
      else {item.status='error';item.error=error.message||'Konversi gagal.';}
    }
    render();
  }
  state.busy=false;state.cancelController=null;
  if(signal.aborted)for(const item of state.queue)if(item.status==='queued')item.status='cancelled';
  render();
  const failed=state.queue.filter(item=>item.status==='error').length;
  const completed=state.queue.filter(item=>item.status==='success').length;
  if(state.cancelled)showToast('Proses dibatalkan. '+completed+' file selesai.');
  else if(failed)showToast(completed+' berhasil · '+failed+' gagal. Detail tersedia pada setiap file.');
  else showToast(completed+' file berhasil dikonversi.');
}
async function downloadAll() {
  const successful=state.queue.filter(item=>item.status==='success'&&item.result);
  if(!successful.length)return;
  const zip=new JSZip();
  successful.forEach((item,index)=>zip.file(String(index+1).padStart(2,'0')+'-'+item.result.filename,item.result.blob));
  const blob=await zip.generateAsync({type:'blob',compression:'DEFLATE',compressionOptions:{level:5}});
  downloadBlob(blob,'file-converter-trove-results.zip');
}
let toastTimer;
function showToast(message) {
  let toast=document.querySelector('.toast');
  if(!toast){toast=document.createElement('div');toast.className='toast';document.body.append(toast);}
  toast.textContent=message;toast.classList.add('show');
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove('show'),4000);
}
render();
