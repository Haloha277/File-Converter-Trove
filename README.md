# File Converter Trove

A local-first browser workspace for converting image, document, spreadsheet, and audio files.

## Run locally
```bash
npm install
npm run dev
```

Production build and tests:
```bash
npm test
npm run build
npm run preview
```

## Architecture
- Vite + vanilla JavaScript ES modules.
- Image conversion uses the browser Image/Canvas APIs.
- Document conversion uses pdf-lib, Mammoth, and SheetJS.
- Audio conversion uses FFmpeg.wasm. The WebAssembly runtime is loaded on first audio conversion.
- ZIP extraction and result packaging use JSZip.
- No application backend is required for the currently implemented conversions.

## Privacy
All input files are processed in the browser. The app does not upload files to a Trove server and does not persist file contents or conversion history. Loading FFmpeg.wasm requires downloading its runtime assets from the configured CDN; the audio file itself stays in the browser.

## Implemented conversions

### Image
- Input formats depend on browser image decoding support.
- Output: PNG, JPEG, WebP, and AVIF when the browser has the corresponding encoder.
- Resize by maximum width/height, quality adjustment, rotation, horizontal/vertical flip.
- Animated GIFs are flattened to the browser-decoded frame; animation is not preserved.
- HEIC/HEIF, TIFF, and some camera formats may not decode in the current browser.

### Document and spreadsheet
- CSV/TSV -> JSON, XLSX, CSV.
- JSON array of objects -> CSV, XLSX, TXT.
- XLSX/XLS -> CSV, JSON, XLSX (first worksheet for CSV/JSON).
- DOCX -> TXT or HTML extraction (layout fidelity is not preserved).
- TXT -> PDF.
- PDF -> PDF normalization.
- HTML -> TXT; Markdown -> HTML/TXT; XML -> JSON/TXT; YAML/RTF -> TXT.
- PDF OCR, PDF-to-editable-DOCX, full-fidelity office rendering, and DOC/DOCX/PPTX/ODT-to-PDF are not implemented.

### Audio
- Input and output depend on codecs included in the FFmpeg.wasm runtime.
- Output targets: MP3, WAV, FLAC, OGG, Opus, AAC, M4A, AIFF.
- Optional bitrate, sample rate, and channel settings.
- Conversion can be memory-intensive and slower on mobile devices.

### ZIP
- Converts compatible files inside an archive and packages converted outputs into a new ZIP.
- Nested ZIP files are skipped.
- Limits: 200 archive entries, 150 MB per uncompressed entry, 500 MB total uncompressed content, and 250 MB per uploaded file.
- Unsupported or failed files are skipped; the app reports an error if no compatible files can be converted.

## Security and limits
- File size and filename validation before queueing.
- ZIP entry count, expanded-size, and compression-ratio checks.
- Unsupported conversion pairs fail instead of merely changing the filename.
- This is a browser-side utility, not a malware scanner. Do not open files from untrusted sources just because they were converted.


## Optional server fallback (hybrid mode)

The separate Express service in \`server/index.js\` uses LibreOffice for office-to-PDF conversions that are not practical in the browser. It is designed for a Railway Docker deployment.

- Browser processing remains the default; no automatic upload is performed.
- The API requires the explicit \`X-File-Upload-Consent: true\` header.
- Configure \`ALLOWED_ORIGINS\` with the exact frontend origins before exposing the service.
- Maximum upload: 30 MB; maximum PDF output: 100 MB; two concurrent conversions; 75-second conversion timeout; 10 requests per 15 minutes per IP.
- Temporary files and the LibreOffice profile are deleted after each request.
- Health endpoint: \`GET /health\`.
- Conversion endpoint: \`POST /api/convert/office\` (multipart field \`file\`; PDF output only).

Docker deployment:
\`\`\`bash
docker build -t file-converter-office .
docker run --rm -p 8080:8080 -e ALLOWED_ORIGINS=https://your-frontend.example file-converter-office
\`\`\`
