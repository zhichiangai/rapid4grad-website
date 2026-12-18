import {createHash} from 'node:crypto';
import type {SupabaseClient} from '@supabase/supabase-js';
import {handoutBucket,handoutPath,maxHandoutBytes,validPdf} from './handout';

export async function verifiedHandout(admin:SupabaseClient,lesson:string,id:string):Promise<Blob|null>{
  try{
    const path=handoutPath(lesson,id);
    const {data:meta,error}=await admin.from('lesson_handouts').select('bytes,digest')
      .eq('lesson_id',lesson).eq('id',id).maybeSingle();
    if(error||!meta||meta.bytes>maxHandoutBytes||meta.bytes<=10)return null;
    const result=await admin.storage.from(handoutBucket).download(path);
    const file=result.data;
    if(result.error||!file||file.size!==meta.bytes)return null;
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(!validPdf(bytes)||createHash('sha256').update(bytes).digest('hex')!==meta.digest)return null;
    return file;
  }catch{
    return null;
  }
}
