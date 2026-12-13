# File Converter Trove — Integration Contract

## Product behavior

1. Image, supported document, spreadsheet, ZIP, and audio conversions run in the browser by default.
2. The browser never uploads a file automatically.
3. The only current server fallback is Office/ODF/text document to PDF via LibreOffice.
4. The UI must show a clear upload-consent control before the fallback is enabled.
5. If the API URL is missing, the app must hide remote-only conversion options and continue to work locally.

## Frontend environment

Set the Vite build-time variable:

\`\`\`env
VITE_OFFICE_CONVERTER_API_URL=https://YOUR-RAILWAY-DOMAIN
\`\`\`

Do not put secrets in this variable. It is a public base URL.

## Backend environment

Set Railway variable:

\`\`\`env
ALLOWED_ORIGINS=https://YOUR-VERCEL-PRODUCTION-ALIAS,https://YOUR-VERCEL-BRANCH-ALIAS
\`\`\`

Use exact origins (scheme + hostname, no path). Do not use a wildcard.

## API call

- Method: \`POST\`
- Path: \`/api/convert/office\`
- Header: \`X-File-Upload-Consent: true\`
- Body: \`multipart/form-data\`, field \`file\`
- Success: \`application/pdf\` bytes
- Error: JSON \`{ "error": "..." }\`

## Supported server input extensions

\`doc\`, \`docx\`, \`odt\`, \`rtf\`, \`txt\`, \`csv\`, \`tsv\`, \`html\`, \`xls\`, \`xlsx\`, \`ods\`, \`ppt\`, \`pptx\`, \`odp\`.

## Server limits

- Upload: 30 MB.
- Output: 100 MB.
- Maximum active conversions: 2.
- Conversion timeout: 75 seconds.
- Rate limit: 10 requests per 15 minutes per IP.
- Temporary input, output, and LibreOffice profile directories are deleted after each request.
- The server does not keep a conversion history.

## Do not claim

- The server is not an OCR service.
- It does not promise perfect layout preservation for every document.
- It does not convert PDF to editable Office formats.
- It does not process macro-enabled files as macros.
