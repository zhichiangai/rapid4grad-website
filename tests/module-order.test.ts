import assert from 'node:assert/strict';
import test from 'node:test';
import {groupLessons,moveLesson} from '../lib/course/module-order';
test('student grouping matches cross-module drag order without mutating the original',()=>{
 const rows=['Direction','Research','Research','Application'].map((module_key,id)=>({id,module_key}));
 const list=groupLessons(rows);
 const next=moveLesson(list,0,2);
 assert.deepEqual(next.map(x=>x.id),[2,3,1,0]);
 assert.equal(next[2].module_key,'Application');
 assert.deepEqual(groupLessons(next),next);
 assert.equal(rows[1].module_key,'Research');
});
