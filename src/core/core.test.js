import test from 'node:test';
import assert from 'node:assert/strict';
import { formatBytes, safeBaseName, extensionOf, detectCategory } from './file-utils.js';
import { convertDocument } from './document-engine.js';

test('file helpers normalize extensions and safe filenames', () => {
  assert.equal(extensionOf('Photo.JPEG'), 'jpeg');
  assert.equal(safeBaseName('../bad:name?.png'), '.._bad_name_');
  assert.equal(formatBytes(1024), '1.00 KB');
});

test('category detection classifies common image, document, and audio files', () => {
  assert.equal(detectCategory(new File(['x'], 'photo.webp', { type: 'image/webp' })), 'image');
  assert.equal(detectCategory(new File(['x'], 'notes.txt', { type: 'text/plain' })), 'document');
  assert.equal(detectCategory(new File(['x'], 'sound.mp3', { type: 'audio/mpeg' })), 'audio');
});

test('CSV converts to JSON with headers', async () => {
  const input = new File(['name,age\nAda,12\nLinus,13'], 'people.csv', { type: 'text/csv' });
  const result = await convertDocument(input, { format: 'json' });
  assert.equal(result.filename, 'people.json');
  assert.deepEqual(JSON.parse(await result.blob.text()), [{ name: 'Ada', age: '12' }, { name: 'Linus', age: '13' }]);
});

test('JSON converts to CSV', async () => {
  const input = new File(['[{"name":"Ada","age":12}]'], 'people.json', { type: 'application/json' });
  const result = await convertDocument(input, { format: 'csv' });
  assert.match(await result.blob.text(), /name,age/);
  assert.match(await result.blob.text(), /Ada,12/);
});

test('TXT converts to a valid PDF document', async () => {
  const input = new File(['Trove conversion test'], 'sample.txt', { type: 'text/plain' });
  const result = await convertDocument(input, { format: 'pdf' });
  const bytes = new Uint8Array(await result.blob.arrayBuffer());
  assert.equal(result.blob.type, 'application/pdf');
  assert.equal(new TextDecoder().decode(bytes.slice(0, 5)), '%PDF-');
});

test('unsupported document conversion fails instead of relabeling the file', async () => {
  const input = new File(['content'], 'file.doc', { type: 'application/msword' });
  await assert.rejects(() => convertDocument(input, { format: 'pdf' }), /belum tersedia/);
});
