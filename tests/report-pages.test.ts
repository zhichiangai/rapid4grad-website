import test from 'node:test';
import assert from 'node:assert/strict';
import {reportPages} from '../lib/course/report-pages';
test('report reads beyond 1000 and discards partial results on failure',async()=>{
 const rows=Array.from({length:1001},(_,i)=>i);
 const result=await reportPages(async(a,b)=>({data:rows.slice(a,b+1),error:null}));
 assert.deepEqual(result.data,rows);
 assert.deepEqual(await reportPages(async(a,b)=>({data:rows.slice(a,b+1),error:a>0})),{failed:true,data:[]});
});
