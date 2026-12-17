import {test} from 'node:test';
import assert from 'node:assert/strict';
import {expired, protectedRun, rotate} from '../scripts/recovery/retention.mjs';
const file=(id:string,day:number)=>({id,name:'rapid-ktfvscyxsdrcrbaemlbl-'+id+'.dump.gcm',parents:['folder'],trashed:false,shared:false,ownedByMe:true,size:'50',description:'rapid-verified-v1:'+id+':50',createdTime:new Date(Date.UTC(2026,0,day,16)).toISOString()});
test('retains five successful Taipei dates, manual copies, and pre-cutover point',()=>{
 const files=[1,2,4,5,6,8].map(n=>file(String(n),n));
 files.push(file(protectedRun,1),file('77',2),{...file('99',2),createdTime:'2026-01-02T15:59:59Z'});
 assert.deepEqual(expired(files,'folder').map((f:{id:string})=>f.id),['1','99']);
 assert.deepEqual(expired(files.slice(0,5),'folder'),[]);
});
test('foreign, unverified and shared files never qualify for deletion',()=>{
 const files=[2,3,4,5,6].map(n=>file(String(n),n));
 for(const change of [{shared:true},{ownedByMe:false},{trashed:true},{parents:['other']},{description:''},{name:'foo.pending'},{size:'0'}])
 assert.deepEqual(expired([...files,{...file('1',1),...change}],'folder'),[]);
});

test('only trash verified expired copies after a complete listing and fresh comparison',async()=>{
 const files=Array.from({length:6},(_,i)=>({...file(String(i+1),1),createdTime:new Date(Date.now()-(5-i)*86400000).toISOString()}));
 const writes:string[]=[];
 let incompleteSearch=true;
 const http=async(url:string,options:RequestInit)=>{
   if(options.method==='PATCH'){
     assert.ok(url.includes('/files/1?'));
     writes.push(String(options.body));
     return Response.json({trashed:true});
   }
   return Response.json(url.includes('/files/1?')?files[0]:{files,incompleteSearch},{headers:{etag:'test'}});
 };
 await assert.rejects(rotate(http,{},'folder','6'),/incomplete/);
 assert.equal(writes.length,0);
 incompleteSearch=false;
 await rotate(http,{},'folder','6');
 assert.deepEqual(writes,['{"trashed":true}']);
});
