import test from 'node:test';
import assert from 'node:assert/strict';
import {demoChange,exampleWorkspace} from '../lib/admin/workspace-demo';
test('admin workspace isolates edits, meetings, reminders and resets',()=>{
 const initial=exampleWorkspace();
 const project=demoChange(initial,'project',{title:'A'});
 const id=project.projects[1].id;
 const task=demoChange(project,'entry',{project:id,title:'B',kind:'task'});
 const edited=demoChange(task,'entry',{id:task.entries[0].id,state:'done'});
 assert.equal(edited.entries[0].title,'B');
 assert.equal(task.entries[0].state,'todo');
 const linked=demoChange(edited,'meeting',{project:id,id:'sample-meeting'});
 assert.equal(linked.meetings[0].project,id);
 const prefs=demoChange(linked,'preferences',{stage:'文獻閱讀'});
 assert.equal(demoChange(prefs,'notifications',{graduated:true,reminders:true}).preferences?.reminders,false);
 assert.deepEqual(initial,exampleWorkspace());
 assert.throws(()=>demoChange(initial,'entry',{url:'javascript:void(0)'}));
});
