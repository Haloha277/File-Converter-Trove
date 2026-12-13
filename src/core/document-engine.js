import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import * as XLSX from 'xlsx';
import mammoth from 'mammoth/mammoth.browser.js';
import { safeBaseName, extensionOf } from './file-utils.js';

async function textFile(file) {
  return await file.text();
}

function parseDelimited(text) {
  const firstLine = text.split(/\r?\n/, 1)[0] || '';
  const delimiter = [',', ';', '\t'].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0];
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
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(v => v !== ''));
}

function rowsToCsv(rows) {
  return rows.map(row => row.map(value => {
    const text = String(value ?? '');
    return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  }).join(',')).join('\r\n');
}

export async function convertDocument(file, options = {}) {
  const from = extensionOf(file.name);
  const to = options.format || 'txt';
  let blob, contentType, details = '';

  if (['csv', 'tsv'].includes(from) && to === 'json') {
    const rows = parseDelimited(await textFile(file));
    const headers = (rows.shift() || []).map((v, i) => v || 'column_' + (i + 1));
    const data = rows.map(row => Object.fromEntries(headers.map((h, i) => [h, row[i] ?? ''])));
    blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    contentType = 'json';
    details = data.length + ' baris';
  } else if (from === 'json' && ['csv', 'txt'].includes(to)) {
    const data = JSON.parse(await textFile(file));
    if (!Array.isArray(data) || data.some(v => !v || typeof v !== 'object' || Array.isArray(v))) throw new Error('Untuk JSON ke CSV, file harus berisi array object.');
    const headers = [...new Set(data.flatMap(row => Object.keys(row)))];
    const csv = rowsToCsv([headers, ...data.map(row => headers.map(h => row[h] ?? ''))]);
    blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    contentType = 'csv';
    details = data.length + ' baris';
  } else if (['csv', 'tsv', 'xlsx', 'xls'].includes(from) && ['xlsx', 'csv', 'json'].includes(to)) {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array' });
    if (to === 'xlsx') {
      const output = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
      blob = new Blob([output], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    } else {
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const output = to === 'json' ? JSON.stringify(XLSX.utils.sheet_to_json(sheet), null, 2) : XLSX.utils.sheet_to_csv(sheet);
      blob = new Blob([output], { type: to === 'json' ? 'application/json' : 'text/csv;charset=utf-8' });
    }
    contentType = to;
    details = workbook.SheetNames.length + ' sheet';
  } else if (from === 'docx' && ['txt', 'html'].includes(to)) {
    const buffer = await file.arrayBuffer();
    const result = to === 'html' ? await mammoth.convertToHtml({ arrayBuffer: buffer }) : await mammoth.extractRawText({ arrayBuffer: buffer });
    blob = new Blob([to === 'html' ? result.value : result.value], { type: to === 'html' ? 'text/html' : 'text/plain;charset=utf-8' });
    contentType = to;
    details = 'Konten DOCX diekstrak';
  } else if (from === 'txt' && to === 'pdf') {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const text = await file.text();
    const lines = text.split(/\r?\n/);
    let page = pdf.addPage();
    let y = page.getHeight() - 48;
    for (const line of lines) {
      if (y < 48) { page = pdf.addPage(); y = page.getHeight() - 48; }
      page.drawText(line.slice(0, 180), { x: 48, y, size: 10, font, color: rgb(0.12, 0.14, 0.18) });
      y -= 14;
    }
    blob = new Blob([await pdf.save()], { type: 'application/pdf' });
    contentType = 'pdf';
    details = lines.length + ' baris';
  } else if (from === 'pdf' && to === 'pdf') {
    const bytes = await file.arrayBuffer();
    const pdf = await PDFDocument.load(bytes);
    blob = new Blob([await pdf.save()], { type: 'application/pdf' });
    contentType = 'pdf';
    details = pdf.getPageCount() + ' halaman';
  } else if (['txt', 'md', 'html', 'xml', 'yaml', 'yml', 'rtf'].includes(from) && ['txt', 'html', 'md', 'json'].includes(to)) {
    const text = await file.text();
    let output = text;
    if (from === 'html' && to === 'txt') {
      const doc = new DOMParser().parseFromString(text, 'text/html');
      output = doc.body.textContent || '';
    } else if (from === 'md' && to === 'html') {
      output = '<!doctype html><meta charset="utf-8"><pre>' + text.replace(/[&<>]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])) + '</pre>';
    } else if (from === 'xml' && to === 'json') {
      const doc = new DOMParser().parseFromString(text, 'application/xml');
      if (doc.querySelector('parsererror')) throw new Error('XML tidak valid.');
      const convert = node => {
        const children = [...node.children];
        if (!children.length) return node.textContent;
        return Object.fromEntries(children.map(child => [child.tagName, convert(child)]));
      };
      output = JSON.stringify({ [doc.documentElement.tagName]: convert(doc.documentElement) }, null, 2);
    }
    blob = new Blob([output], { type: to === 'json' ? 'application/json' : to === 'html' ? 'text/html' : 'text/plain;charset=utf-8' });
    contentType = to;
  } else {
    throw new Error('Kombinasi ' + from.toUpperCase() + ' → ' + to.toUpperCase() + ' belum tersedia. Pilih konversi yang ditandai tersedia.');
  }

  return { blob, filename: safeBaseName(file.name) + '.' + contentType, details };
}
