import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import multer from 'multer';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const app=express();
const port=Number(process.env.PORT)||8080;
const MAX_UPLOAD=30*1024*1024;
const MAX_OUTPUT=100*1024*1024;
const TIMEOUT_MS=75_000;
const allowedExtensions=new Set(['doc','docx','odt','rtf','txt','csv','tsv','html','xls','xlsx','ods','ppt','pptx','odp']);
const configuredOrigins=(process.env.ALLOWED_ORIGINS||'').split(',').map(v=>v.trim()).filter(Boolean);
const allowedOrigins=configuredOrigins.length?configuredOrigins:['http://localhost:5173','http://127.0.0.1:5173'];
let activeJobs=0;
const maxConcurrentJobs=2;

app.disable('x-powered-by');
app.use(helmet({contentSecurityPolicy:false,crossOriginResourcePolicy:{policy:'cross-origin'}}));
app.use(cors({
  origin(origin,callback){
    if(!origin||allowedOrigins.includes(origin))return callback(null,true);
    return callback(new Error('Origin tidak diizinkan.'));
  },
  methods:['GET','POST','OPTIONS'],
  allowedHeaders:['Content-Type','X-File-Upload-Consent'],
  maxAge:600
}));
app.get('/health',(_req,res)=>res.status(200).json({ok:true,service:'file-converter-office-fallback'}));

const upload=multer({
  storage:multer.memoryStorage(),
  limits:{fileSize:MAX_UPLOAD,files:1,fields:2,parts:4},
  fileFilter(_req,file,callback){
    const ext=path.extname(file.originalname||'').slice(1).toLowerCase();
    if(!allowedExtensions.has(ext))return callback(new Error('Format dokumen ini tidak didukung oleh fallback server.'));
    callback(null,true);
  }
});
const limiter=rateLimit({windowMs:15*60*1000,limit:10,standardHeaders:'draft-8',legacyHeaders:false,message:{error:'Batas permintaan sementara tercapai. Coba lagi nanti.'}});

function cleanName(value){
  const base=path.basename(String(value||'document')).replace(/[\u0000-\u001f\\/:*?"<>|]/g,'_').replace(/^\.+/,'').slice(0,100);
  return base||'document';
}
function validateSignature(buffer,extension){
  if(!buffer?.length)throw new Error('File kosong.');
  const zip=buffer.length>=4&&buffer[0]===0x50&&buffer[1]===0x4b;
  const ole=buffer.length>=8&&Buffer.from(buffer.subarray(0,8)).equals(Buffer.from([0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1]));
  const rtf=buffer.subarray(0,5).toString('ascii')==='{\\rtf';
  const textLike=['txt','csv','tsv','html'].includes(extension);
  const zipLike=['docx','xlsx','pptx','odt','ods','odp'].includes(extension);
  const oleLike=['doc','xls','ppt'].includes(extension);
  if(zipLike&&!zip)throw new Error('Isi file tidak cocok dengan ekstensi dokumen ZIP Office/ODF.');
  if(oleLike&&!ole)throw new Error('Isi file tidak cocok dengan format Office lama.');
  if(extension==='rtf'&&!rtf)throw new Error('Isi file tidak cocok dengan format RTF.');
  if(textLike){
    if(buffer.includes(0))throw new Error('File teks memiliki byte biner yang tidak valid.');
    try{new TextDecoder('utf-8',{fatal:true}).decode(buffer);}catch{throw new Error('File teks harus menggunakan UTF-8 yang valid.');}
  }
}
function runLibreOffice(inputPath,outputDir,profileDir){
  return new Promise((resolve,reject)=>{
    const args=['--headless','--nologo','--nodefault','--nolockcheck','--norestore',
      '-env:UserInstallation='+pathToFileURL(profileDir).href,
      '--convert-to','pdf','--outdir',outputDir,inputPath];
    const child=spawn('soffice',args,{cwd:outputDir,env:{...process.env,HOME:outputDir,TMPDIR:outputDir},stdio:['ignore','pipe','pipe']});
    let stderr='';
    const timer=setTimeout(()=>{child.kill('SIGKILL');reject(new Error('Konversi server melewati batas waktu 75 detik.'));},TIMEOUT_MS);
    child.stderr.on('data',chunk=>{stderr=(stderr+chunk.toString()).slice(-6000);});
    child.on('error',error=>{clearTimeout(timer);reject(new Error('LibreOffice tidak dapat dijalankan: '+error.message));});
    child.on('close',code=>{clearTimeout(timer);if(code===0)resolve();else reject(new Error(stderr.trim()||'LibreOffice gagal memproses dokumen.'));});
  });
}

app.post('/api/convert/office',limiter,(req,res,next)=>{
  if(req.get('x-file-upload-consent')!=='true')return res.status(428).json({error:'Persetujuan upload eksplisit diperlukan.'});
  upload.single('file')(req,res,async error=>{
    if(error)return next(error);
    if(!req.file)return res.status(400).json({error:'File dokumen wajib disertakan.'});
    if(activeJobs>=maxConcurrentJobs)return res.status(429).json({error:'Server sedang sibuk. Coba lagi sebentar.'});
    activeJobs++;
    let tempDir;
    try{
      const extension=path.extname(req.file.originalname).slice(1).toLowerCase();
      validateSignature(req.file.buffer,extension);
      tempDir=await mkdtemp(path.join(os.tmpdir(),'trove-office-'));
      const profileDir=path.join(tempDir,'lo-profile');
      const inputName=randomUUID()+'.'+extension;
      const inputPath=path.join(tempDir,inputName);
      await writeFile(inputPath,req.file.buffer,{flag:'wx'});
      await runLibreOffice(inputPath,tempDir,profileDir);
      const outputPath=path.join(tempDir,path.basename(inputName,path.extname(inputName))+'.pdf');
      const outputStats=await stat(outputPath);
      if(outputStats.size<8||outputStats.size>MAX_OUTPUT)throw new Error('Ukuran hasil PDF tidak valid atau melewati batas 100 MB.');
      const pdf=await readFile(outputPath);
      if(pdf.subarray(0,5).toString('ascii')!=='%PDF-')throw new Error('Output dari LibreOffice bukan PDF yang valid.');
      const outputName=cleanName(path.basename(req.file.originalname,path.extname(req.file.originalname)))+'.pdf';
      const headerName=[...outputName].map(char=>{const code=char.charCodeAt(0);return code<32||code>126?'_':char;}).join('').replaceAll('"','_').replaceAll('\\','_');
      res.set({
        'Content-Type':'application/pdf',
        'Content-Disposition':'attachment; filename="file.pdf"; filename*=UTF-8\'\' '+encodeURIComponent(outputName),
        'Content-Length':String(pdf.length),
        'Cache-Control':'no-store, max-age=0',
        'X-Content-Type-Options':'nosniff',
        'X-Conversion-Engine':'LibreOffice'
      });
      return res.status(200).send(pdf);
    }catch(error){
      return res.status(422).json({error:error.message||'Konversi dokumen gagal.'});
    }finally{
      activeJobs--;
      if(tempDir)await rm(tempDir,{recursive:true,force:true}).catch(()=>{});
    }
  });
});
app.use((error,_req,res,_next)=>{
  const status=error instanceof multer.MulterError?(error.code==='LIMIT_FILE_SIZE'?413:400):error.message==='Origin tidak diizinkan.'?403:400;
  res.status(status).json({error:status===413?'Ukuran file melewati batas 30 MB.':error.message||'Permintaan tidak valid.'});
});

app.listen(port,'0.0.0.0',()=>process.stdout.write('Office fallback listening on '+port+'\n'));
