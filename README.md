# File Converter Trove

A local-first file conversion workspace for images, documents, and audio.

## Stack
- Vite + vanilla JavaScript (ES modules)
- Canvas API for browser-native image conversion
- SheetJS for spreadsheet and delimited-data conversion
- Mammoth for DOCX text/HTML extraction
- pdf-lib for PDF creation and manipulation
- FFmpeg.wasm for browser-based audio conversion
- JSZip for ZIP archives and batch downloads

## Run locally
```bash
npm install
npm run dev
```

## Production build
```bash
npm run build
npm run preview
```

## Privacy
Processing is local-first. Files are not sent to a Trove server. Audio conversion downloads the FFmpeg WebAssembly runtime on first use; the audio file itself remains in the browser. No analytics or file-content history is stored.

## Current conversion coverage
- Images: PNG, JPEG, WebP, and AVIF when the current browser supports decoding and encoding.
- Documents: CSV/TSV, JSON, XLSX/XLS, DOCX text/HTML extraction, text-to-PDF, and selected text/markup conversions.
- Audio: formats supported by the bundled FFmpeg.wasm runtime and its codecs.
- ZIP: extracts compatible files for conversion and packages converted results for download.

Unsupported combinations are rejected instead of returning a mislabeled output. Browser codec support and large-file performance vary by device.

## Limits
- Maximum input size is currently 250 MB per file.
- Animated GIF, HEIC/HEIF, TIFF, and some proprietary formats may require decoders not available in the browser.
- DOCX layout is not preserved when extracting to text or HTML.
- Scanned PDF OCR and office-layout-perfect PDF conversions are not currently provided.
