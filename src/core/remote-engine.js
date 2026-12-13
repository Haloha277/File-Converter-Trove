import { safeBaseName } from './file-utils.js';

const API_BASE=(import.meta.env.VITE_OFFICE_CONVERTER_API_URL||'').trim().replace(/\/+$/,'');

export const isOfficeFallbackAvailable=Boolean(API_BASE);
export const REMOTE_OFFICE_EXTENSIONS=new Set(['doc','docx','odt','rtf','xls','xlsx','ods','ppt','pptx','odp','csv','tsv','html']);

export function requiresRemoteOfficePdf(file){
  return REMOTE_OFFICE_EXTENSIONS.has(file.name.split('.').pop().toLowerCase());
}

export async function convertOfficeRemote(file,signal){
  if(!API_BASE)throw new Error('Server fallback belum dikonfigurasi.');
  if(file.size>30*1024*1024)throw new Error('File server fallback maksimal 30 MB.');
  const form=new FormData();
  form.append('file',file,file.name);
  const response=await fetch(API_BASE+'/api/convert/office',{
    method:'POST',
    headers:{'X-File-Upload-Consent':'true'},
    body:form,
    signal,
    cache:'no-store'
  });
  if(!response.ok){
    let message='Server fallback gagal memproses dokumen.';
    try{message=(await response.json()).error||message;}catch{}
    throw new Error(message);
  }
  const blob=await response.blob();
  if(blob.type!=='application/pdf')throw new Error('Server mengembalikan format yang tidak sesuai.');
  const signature=new TextDecoder().decode(await blob.slice(0,5).arrayBuffer());
  if(signature!=='%PDF-')throw new Error('Hasil server bukan file PDF yang valid.');
  return {blob,filename:safeBaseName(file.name)+'.pdf',details:'LibreOffice · server fallback'};
}
