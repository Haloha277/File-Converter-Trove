import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { formatBytes, safeBaseName, extensionOf, detectCategory, validateFile } from './file-utils.js';
import { convertDocument, getDocumentTargets } from './document-engine.js';

test('file helpers normalize extensions, names, and sizes', () => {
  assert.equal(extensionOf('Photo.JPEG'), 'jpeg');
  assert.equal(safeBaseName('../bad:name?.png'), 'bad_name_');
  assert.equal(formatBytes(1024), '1.00 KB');
  assert.equal(safeBaseName('../../folder/file.pdf'), 'file');
});

test('category detection classifies image, document, and audio files', () => {
  assert.equal(detectCategory(new File(['x'], 'photo.webp', { type:'image/webp' })), 'image');
  assert.equal(detectCategory(new File(['x'], 'notes.txt', { type:'text/plain' })), 'document');
  assert.equal(detectCategory(new File(['x'], 'sound.mp3', { type:'audio/mpeg' })), 'audio');
});

test('file validation rejects empty and oversized files', () => {
  assert.throws(()=>validateFile(new File([], 'empty.txt')), /kosong/);
  const oversized = Object.create(File.prototype);
  Object.defineProperties(oversized,{size:{value:250*1024*1024+1},name:{value:'large.bin'}});
  assert.throws(()=>validateFile(oversized), /250 MB/);
});

test('document registry exposes only supported pairs', () => {
  assert.deepEqual(getDocumentTargets(new File(['x'],'table.csv')), ['json','xlsx','csv']);
  assert.deepEqual(getDocumentTargets(new File(['x'],'scan.pdf')), ['pdf']);
  assert.deepEqual(getDocumentTargets(new File(['x'],'legacy.doc')), []);
});


test('Office-to-PDF is offered only when the remote fallback is configured', () => {
  const docx = new File(['x'],'report.docx');
  assert.deepEqual(getDocumentTargets(docx), ['txt','html']);
  assert.deepEqual(getDocumentTargets(docx,true), ['txt','html','pdf']);
});

test('CSV converts to JSON with headers', async () => {
  const input = new File(['name,age\nAda,12\nLinus,13'], 'people.csv', { type:'text/csv' });
  const result = await convertDocument(input,{format:'json'});
  assert.equal(result.filename,'people.json');
  assert.deepEqual(JSON.parse(await result.blob.text()),[{name:'Ada',age:'12'},{name:'Linus',age:'13'}]);
});

test('JSON converts to CSV with quoted commas', async () => {
  const input = new File(['[{"name":"Ada, Lovelace","age":12}]'],'people.json',{type:'application/json'});
  const result = await convertDocument(input,{format:'csv'});
  assert.match(await result.blob.text(),/name/);
  assert.match(await result.blob.text(),/"Ada, Lovelace"/);
});

test('CSV converts to a readable XLSX workbook', async () => {
  const input = new File(['name,age\nAda,12'],'people.csv',{type:'text/csv'});
  const result = await convertDocument(input,{format:'xlsx'});
  const workbook = XLSX.read(await result.blob.arrayBuffer(),{type:'array'});
  assert.deepEqual(XLSX.utils.sheet_to_json(workbook.Sheets.Sheet1),[{name:'Ada',age:'12'}]);
});

test('TXT converts to a valid PDF document', async () => {
  const input = new File(['Trove conversion test'],'sample.txt',{type:'text/plain'});
  const result = await convertDocument(input,{format:'pdf'});
  const bytes = new Uint8Array(await result.blob.arrayBuffer());
  assert.equal(result.blob.type,'application/pdf');
  assert.equal(new TextDecoder().decode(bytes.slice(0,5)),'%PDF-');
});

test('unsupported document conversion fails instead of relabeling the file', async () => {
  const input = new File(['content'],'file.doc',{type:'application/msword'});
  await assert.rejects(()=>convertDocument(input,{format:'pdf'}),/belum tersedia/);
});
