import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import * as XLSX from 'xlsx';
import mammoth from 'mammoth/mammoth.browser.js';
import { safeBaseName, extensionOf } from './file-utils.js';


export const REMOTE_OFFICE_EXTENSIONS = new Set(['doc','docx','odt','rtf','xls','xlsx','ods','ppt','pptx','odp','csv','tsv','html']);

const DOCUMENT_TARGETS = {
  csv:['json','xlsx','csv'], tsv:['json','xlsx','csv'],
  json:['csv','xlsx','txt'],
  xlsx:['csv','json','xlsx'], xls:['csv','json','xlsx'],
  docx:['txt','html'], txt:['pdf'], pdf:['pdf'],
  html:['txt'], md:['html','txt'], xml:['json','txt'],
  yaml:['txt'], yml:['txt'], rtf:['txt']
};

export function getDocumentTargets(file, remoteAvailable = false) {
  const ext=extensionOf(file.name);
  const targets=[...(DOCUMENT_TARGETS[ext]||[])];
  if(remoteAvailable&&REMOTE_OFFICE_EXTENSIONS.has(ext)&&!targets.includes('pdf'))targets.push('pdf');
  return targets;
}

function parseDelimited(text, preferred) {
  const firstLine = text.split(/\r?\n/, 1)[0] || '';
  const delimiter = preferred || [',', ';', '\t'].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0];
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i], next = text[i + 1];
    if (char === '"' && quoted && next === '"') { cell += '"'; i++; }
    else if (char === '"') quoted = !quoted;
    else if (char === delimiter && !quoted) { row.push(cell); cell = ''; }
    else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && next === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += char;
  }
  if (quoted) throw new Error('CSV memiliki tanda kutip yang tidak berpasangan.');
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(v => v !== ''));
}

function rowsToCsv(rows) {
  return rows.map(row => row.map(value => {
    const text = String(value ?? '');
    return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  }).join(',')).join('\r\n');
}

function makeBlob(content, type) { return new Blob([content], { type }); }

async function textToPdf(file) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const text = await file.text();
  const lines = text.split(/\r?\n/);
  let page = pdf.addPage();
  let y = page.getHeight() - 48;
  for (const sourceLine of lines) {
    const line = sourceLine.replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '?');
    const chunks = line.match(/.{1,100}(?:\s|$)|.{1,100}/g) || [''];
    for (const chunk of chunks) {
      if (y < 48) { page = pdf.addPage(); y = page.getHeight() - 48; }
      page.drawText(chunk, { x:48, y, size:10, font, color:rgb(0.12,0.14,0.18) });
      y -= 14;
    }
  }
  return new Blob([await pdf.save()], { type:'application/pdf' });
}

export async function convertDocument(file, options = {}) {
  const from = extensionOf(file.name);
  const to = options.format || 'txt';
  let blob, details = '';
  const text = () => file.text();

  if (['csv','tsv'].includes(from) && ['json','xlsx','csv'].includes(to)) {
    const rows = parseDelimited(await text(), from === 'tsv' ? '\t' : undefined);
    if (to === 'json') {
      const headers = (rows.shift() || []).map((v,i) => v || 'column_' + (i+1));
      const data = rows.map(row => Object.fromEntries(headers.map((h,i) => [h,row[i] ?? ''])));
      blob = makeBlob(JSON.stringify(data,null,2),'application/json');
      details = data.length + ' baris';
    } else if (to === 'xlsx') {
      const sheet = XLSX.utils.aoa_to_sheet(rows);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook,sheet,'Sheet1');
      blob = new Blob([XLSX.write(workbook,{bookType:'xlsx',type:'array'})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
      details = rows.length + ' baris';
    } else {
      blob = makeBlob(rowsToCsv(rows),'text/csv;charset=utf-8');
      details = rows.length + ' baris';
    }
  } else if (from === 'json' && ['csv','txt','xlsx'].includes(to)) {
    const data = JSON.parse(await text());
    if (!Array.isArray(data) || data.some(v => !v || typeof v !== 'object' || Array.isArray(v))) throw new Error('JSON ke CSV/XLSX memerlukan array object.');
    const headers = [...new Set(data.flatMap(row => Object.keys(row)))];
    const rows = [headers,...data.map(row => headers.map(h => row[h] ?? ''))];
    if (to === 'xlsx') {
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook,XLSX.utils.aoa_to_sheet(rows),'Sheet1');
      blob = new Blob([XLSX.write(workbook,{bookType:'xlsx',type:'array'})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
    } else blob = makeBlob(rowsToCsv(rows), 'text/csv;charset=utf-8');
    details = data.length + ' baris';
  } else if (['xlsx','xls'].includes(from) && ['csv','json','xlsx'].includes(to)) {
    const workbook = XLSX.read(await file.arrayBuffer(), { type:'array', cellDates:true });
    const first = workbook.Sheets[workbook.SheetNames[0]];
    if (!first) throw new Error('Workbook tidak memiliki worksheet.');
    if (to === 'xlsx') blob = new Blob([XLSX.write(workbook,{bookType:'xlsx',type:'array'})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
    else if (to === 'json') blob = makeBlob(JSON.stringify(XLSX.utils.sheet_to_json(first,{defval:''}),null,2),'application/json');
    else blob = makeBlob(XLSX.utils.sheet_to_csv(first),'text/csv;charset=utf-8');
    details = workbook.SheetNames.length + ' sheet; sheet pertama diekspor';
  } else if (from === 'docx' && ['txt','html'].includes(to)) {
    const buffer = await file.arrayBuffer();
    const result = to === 'html' ? await mammoth.convertToHtml({arrayBuffer:buffer}) : await mammoth.extractRawText({arrayBuffer:buffer});
    blob = makeBlob(result.value,to === 'html' ? 'text/html;charset=utf-8' : 'text/plain;charset=utf-8');
    details = 'Konten DOCX diekstrak; tata letak tidak dipertahankan';
  } else if (from === 'txt' && to === 'pdf') {
    blob = await textToPdf(file);
    details = 'PDF dibuat dari teks';
  } else if (from === 'pdf' && to === 'pdf') {
    const pdf = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption:false });
    blob = new Blob([await pdf.save()],{type:'application/pdf'});
    details = pdf.getPageCount() + ' halaman; PDF dinormalisasi';
  } else if (['txt','md','html','xml','yaml','yml','rtf'].includes(from) && ['txt','html','md','json'].includes(to)) {
    const source = await text();
    let output = source;
    if (from === 'html' && to === 'txt') {
      const doc = new DOMParser().parseFromString(source,'text/html');
      if (doc.querySelector('parsererror')) throw new Error('HTML tidak valid.');
      output = doc.body.textContent || '';
    } else if (from === 'md' && to === 'html') {
      output = '<!doctype html><meta charset="utf-8"><pre>' + source.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])) + '</pre>';
    } else if (from === 'xml' && to === 'json') {
      const doc = new DOMParser().parseFromString(source,'application/xml');
      if (doc.querySelector('parsererror')) throw new Error('XML tidak valid.');
      const convert = node => {
        const children = [...node.children];
        if (!children.length) return node.textContent;
        return Object.fromEntries(children.map(child => [child.tagName,convert(child)]));
      };
      output = JSON.stringify({[doc.documentElement.tagName]:convert(doc.documentElement)},null,2);
    } else if (from === 'json' && to === 'txt') output = source;
    blob = makeBlob(output,to === 'json' ? 'application/json' : to === 'html' ? 'text/html;charset=utf-8' : 'text/plain;charset=utf-8');
  } else {
    throw new Error('Kombinasi ' + from.toUpperCase() + ' → ' + to.toUpperCase() + ' belum tersedia. File asli tidak diubah.');
  }

  const actualExtension = to === 'csv' && from === 'tsv' ? 'csv' : to;
  return { blob, filename:safeBaseName(file.name) + '.' + actualExtension, details };
}
