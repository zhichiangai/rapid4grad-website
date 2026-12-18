import test from 'node:test';
import assert from 'node:assert/strict';
import {readUploadStatus} from '../lib/course/upload-status';
test('concurrent uploads to one lesson cannot borrow a result',async()=>{
 const signal=new AbortController().signal;
 const lookup:typeof fetch=async url=>{
   const uploadId=new URL(String(url),'http://localhost').searchParams.get('upload');
   return Response.json({success:true,uploadId,status:uploadId==='older'?'processing':'ready'});
 };
 assert.deepEqual(await Promise.all(['older','newer'].map(id=>readUploadStatus('lesson',id,signal,lookup))),['processing','ready']);
 await assert.rejects(readUploadStatus('lesson','older',signal,async()=>Response.json({success:true,uploadId:'newer',status:'ready'})),/mismatch/);
 await assert.rejects(readUploadStatus('lesson','older',signal,async()=>new Response(null,{status:503})),/unavailable/);
});
