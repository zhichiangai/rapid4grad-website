import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validPdf,handoutPath,maxHandoutBytes} from '../lib/course/handout';
test('private handout paths and upload boundaries',()=>{
 const encode=(s:string)=>new TextEncoder().encode(s);
 assert.ok(validPdf(encode('%PDF-1.7\n%%EOF\n')));
 assert.ok(!validPdf(encode('%PDF-1.7 incomplete')));
 assert.ok(!validPdf(encode('not a pdf %%EOF')));
 assert.ok(!validPdf(new Uint8Array(maxHandoutBytes+1)));
 const a=crypto.randomUUID(),b=crypto.randomUUID();
 assert.equal(handoutPath(a,b),a+'/'+b+'.pdf');
 assert.throws(()=>handoutPath(a,'../'+b));
});

import {createHash} from 'node:crypto';
import type {SupabaseClient} from '@supabase/supabase-js';
import {verifiedHandout} from '../lib/course/verified-handout';
test('release and download reject missing, mismatched and inaccessible handouts',async()=>{
 const lesson=crypto.randomUUID(),id=crypto.randomUUID();
 const original='%PDF-1.7\ncontent A\n%%EOF';
 const meta={bytes:original.length,digest:createHash('sha256').update(original).digest('hex')};
 let file:Blob|null=new Blob([original]);
 const filters:string[]=[];
 const query={select(){return this},eq(key:string,value:string){filters.push(key+'='+value);return this},async maybeSingle(){return {data:meta}}};
 const db={from:()=>query,storage:{from:()=>({download:async(path:string)=>{
   assert.equal(path,lesson+'/'+id+'.pdf');
   return {data:file};
 }})}} as unknown as SupabaseClient;
 assert.equal(await verifiedHandout(db,lesson,id),file);
 assert.deepEqual(filters,['lesson_id='+lesson,'id='+id]);
 file=new Blob([original.replace('A','B')]);
 assert.equal(await verifiedHandout(db,lesson,id),null);
 file=new Blob([original.slice(1)]);
 assert.equal(await verifiedHandout(db,lesson,id),null);
 file=null;
 assert.equal(await verifiedHandout(db,lesson,id),null);
 assert.equal(await verifiedHandout({} as SupabaseClient,lesson,id),null);
});
