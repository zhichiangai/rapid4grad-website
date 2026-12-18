import {PGlite} from '@electric-sql/pglite';
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedDatabase} from './isolated-db';
test('switch protects active playback, rejects stale tabs and supports rollback',async()=>{
 const db=await isolatedDatabase();
 try{
 const actor=crypto.randomUUID(),lid=crypto.randomUUID(),a=crypto.randomUUID(),b=crypto.randomUUID();
 await db.exec(`insert into auth.users(id,email) values ('${actor}','admin@example.invalid');
 update profiles set role='admin' where id='${actor}';
 insert into course_lessons(id,course_id,title,slug,module_key,access_level,video_provider,video_status,sort_order)
 select '${lid}',id,'demo','example','Research','full_course','mux','empty',1000 from courses limit 1;
 insert into course_video_versions(id,lesson_id,version_number,video_provider,status,playback_id,mux_asset_id)
 values ('${a}','${lid}',1,'mux','ready','first','asset1'),('${b}','${lid}',2,'mux','ready','second','asset2');`);
 await db.exec(`select order_course(course_id,array[id],array[id],array[module_key],array[module_key]) from course_lessons where id='${lid}'`);
 await assert.rejects(db.exec(`select order_course(course_id,array[id],array[]::uuid[],array[module_key],array[module_key]) from course_lessons where id='${lid}'`),/stale/);
 const another=crypto.randomUUID();
 await db.query("insert into course_lessons(id,course_id,title,slug,module_key,access_level,video_provider,video_status,sort_order) select $1,course_id,'next','next','Direction','full_course','mux','empty',20 from course_lessons where id=$2",[another,lid]);
 const order=()=>db.query("select order_course(course_id,array[id,$2::uuid],array[$2::uuid,id],array['Research','Direction'],array['Application','Application']) from course_lessons where id=$1",[lid,another]);
 await order();
 await assert.rejects(order(),/stale/);
 assert.deepEqual((await db.query("select id,module_key from course_lessons where id in ($1,$2) order by sort_order",[lid,another])).rows,[{id:another,module_key:'Application'},{id:lid,module_key:'Application'}]);
 await assert.rejects(db.query("select order_course(course_id,array[$2::uuid,id],array[id,id],array['Application','Application'],array['Research','Research']) from course_lessons where id=$1",[lid,another]),/stale/);
 const swap=(id:string,expected:string|null,kind='refresh')=>db.query('select activate_video(id,$1,$2,$3,$4,release_key,handout_id,material_url,$5) from course_lessons where id=$6',[id,expected,actor,'test',kind,lid]);
 await db.exec('set role authenticated');
 await assert.rejects(swap(a,null),/permission denied/);
 await db.exec('reset role');
 await assert.rejects(db.query("delete from course_lessons where id=$1",[lid]),/history protected/);
 await swap(a,null);
 await assert.rejects(swap(b,null),/stale/);
 const file1=crypto.randomUUID(),file2=crypto.randomUUID();
 await db.query("insert into lesson_handouts(id,lesson_id,title,bytes,digest) values ($1,$2,'v1',55,repeat('a',64)),($3,$2,'v2',100,repeat('b',64))",[file1,lid,file2]);
 await assert.rejects(db.query("insert into lesson_handouts(id,lesson_id,title,bytes,digest) values ($1,$2,'copy',55,repeat('a',64))",[crypto.randomUUID(),lid]),/unique/);
 assert.deepEqual((await db.query("select lesson_storage($1)->'bytes' total",[lid])).rows,[{total:155}]);
 const choose=(id:string,prior:string|null)=>db.query('select choose_handout(id,$1,$2,release_key) from course_lessons where id=$3',[id,prior,lid]);
 await db.exec('set role authenticated');
 await assert.rejects(db.query('select * from lesson_handouts'),/permission denied/);
 await assert.rejects(db.query('select choose_handout($1,$2,null,null)',[lid,file1]),/permission denied/);
 await db.exec('reset role');
 await choose(file1,null);
 await assert.rejects(choose(file2,null),/stale handout/);
 const session=crypto.randomUUID();
 const release=(await db.query<{release_key:string}>('select release_key from course_lessons where id=$1',[lid])).rows[0].release_key;
 const staleSwitch=(key:string,pdf:string|null,material:string|null)=>db.query("select activate_video($1,$2,'first',$3,'test',$4,$5,$6)",[lid,b,actor,key,pdf,material]);
 await assert.rejects(staleSwitch(release,null,null),/stale/);
 await assert.rejects(swap(a,'first'),/already active/);
 const ask=()=>db.query("insert into course_questions(user_id,lesson_id,release_key,timestamp_seconds,body) values ($1,$2,$3,42,'demo') returning video_version_id",[actor,lid,release]);
 assert.deepEqual((await ask()).rows,[{video_version_id:a}]);
 await db.query('insert into course_view_sessions(id,user_id,lesson_id,release_key) select $1,$2,id,release_key from course_lessons where id=$3',[session,actor,lid]);
 await db.query("insert into course_progress(user_id,lesson_id,status,progress_seconds,release_key) select $1,id,'in_progress',41,release_key from course_lessons where id=$2",[actor,lid]);
 const old=(await db.query('select release_key from course_progress')).rows[0] as {release_key:string};
 await db.query("update course_lessons set material_url='https://example.com/lesson1' where id=$1",[lid]);
 await assert.rejects(staleSwitch(release,file1,null),/stale/);
 await swap(b,'first');
 await choose(file2,file1);
 assert.deepEqual((await db.query('select progress_seconds,resume_choice from course_progress')).rows,[{progress_seconds:41,resume_choice:true}]);
 await assert.rejects(db.query('update course_progress set release_key=$1,progress_seconds=88',[old.release_key]),/stale playback/);
 await db.query("update course_lessons set material_url='https://example.com/lesson2' where id=$1",[lid]);
 await db.query(`insert into course_watch_segments(session_id,user_id,lesson_id,sequence_number,start_seconds,end_seconds,transition_kind) values ($1,$2,$3,1,0,5,'continuous')`,[session,actor,lid]);
 assert.deepEqual((await db.query('select video_version_id from course_watch_segments where session_id=$1',[session])).rows,[{video_version_id:a}]);
 const metrics=await db.query("select version_metrics($1)->$2::text->'bins' as bins",[lid,a]);
 assert.deepEqual(metrics.rows,[{bins:[[0,1,0,0]]}]);
 await db.query('insert into course_view_sessions(user_id,lesson_id,release_key) select $1,id,release_key from course_lessons where id=$2',[actor,lid]);
 assert.deepEqual((await db.query('select video_version_id from course_view_sessions where id<>$1',[session])).rows,[{video_version_id:b}]);
 const totals = await db.query("select learners::int,starts::int from course_learning_rollup(null) where lesson_id=$1",[lid]);
 assert.deepEqual(totals.rows,[{learners:1,starts:2}]);
 assert.equal((await db.query("select * from course_learning_rollup(now()+interval '1 day')")).rows.length,0);
 await db.exec("set role authenticated");
 await assert.rejects(db.query("select * from course_learning_rollup(null)"),/permission denied/);
 await db.exec("reset role");
 await db.query("update course_progress set status='completed',completed_at=now()");
 await swap(a,'second','remake');
 assert.deepEqual((await db.query('select progress_seconds,resume_choice from course_progress')).rows,[{progress_seconds:0,resume_choice:false}]);
 await db.query("update course_progress set status='in_progress',completed_at=null,progress_seconds=11");
 await swap(b,'first','minor');
 assert.deepEqual((await db.query('select status,progress_seconds,resume_choice from course_progress')).rows,[{status:'completed',progress_seconds:11,resume_choice:false}]);
 await swap(a,'second');
 assert.deepEqual((await db.query('select handout_id from course_lessons where id=$1',[lid])).rows,[{handout_id:file1}]);
 assert.deepEqual((await db.query('select material_url from course_lessons where id=$1',[lid])).rows,[{material_url:'https://example.com/lesson1'}]);
 assert.deepEqual((await db.query('select video_external_id,is_published from course_lessons where id=$1',[lid])).rows,[{video_external_id:'first',is_published:false}]);
 await assert.rejects(staleSwitch(release,file1,'https://example.com/lesson1'),/stale/);
 const flag=(id:string,requested=true)=>db.query('select mark_course_archive(id,$1,release_key,$2) from course_lessons where id=$3',[id,requested,lid]);
 await assert.rejects(flag(a),/protected/);
 await assert.rejects(flag(b),/protected/);
 await assert.rejects(db.query('select mark_course_archive($1,$2,$3,true)',[lid,b,release]),/stale/);
 const segment=(seq:number,start:number,end:number)=>db.query("insert into course_watch_segments(session_id,user_id,lesson_id,sequence_number,start_seconds,end_seconds,transition_kind) values ($1,$2,$3,$4,$5,$6,'continuous')",[session,actor,lid,seq,start,end]);
 await assert.rejects(ask(),/stale release/);
 await assert.rejects(db.query("insert into course_view_sessions(user_id,lesson_id,release_key) values ($1,$2,$3)",[actor,lid,release]),/stale release/);
 await segment(3,10,20);
 await segment(2,5,10);
 await assert.rejects(segment(2,5,10),/unique/);
 await db.query("update course_view_sessions set max_position_seconds=12 where id=$1",[session]);
 assert.deepEqual((await db.query("select watch_time_seconds,last_position_seconds,max_position_seconds from course_view_sessions where id=$1",[session])).rows,[{watch_time_seconds:20,last_position_seconds:20,max_position_seconds:20}]);
 const retained=async(source=db)=> (await source.query(`select
  (select jsonb_agg(to_jsonb(v) order by id) from course_video_versions v where lesson_id=$1) versions,
  (select jsonb_agg(to_jsonb(p) order by user_id) from course_progress p where lesson_id=$1) progress,
  (select jsonb_agg(to_jsonb(s) order by id) from course_view_sessions s where lesson_id=$1) sessions,
  (select jsonb_agg(to_jsonb(q) order by id) from course_questions q where lesson_id=$1) questions,
  (select jsonb_agg(to_jsonb(h) order by id) from lesson_handouts h where lesson_id=$1) pdf`,[lid])).rows;
 const before=await retained();
 const snapshot=await db.dumpDataDir();
 const restored=new PGlite({loadDataDir:snapshot,extensions:{pgcrypto}});
 try{
   assert.deepEqual(await retained(restored),before);
   assert.deepEqual((await restored.query('select video_external_id,handout_id from course_lessons where id=$1',[lid])).rows,[{video_external_id:'first',handout_id:file1}]);
   assert.deepEqual((await restored.query('select * from course_switches order by id')).rows,(await db.query('select * from course_switches order by id')).rows);
   assert.deepEqual((await restored.query('select * from course_watch_segments order by id')).rows,(await db.query('select * from course_watch_segments order by id')).rows);
 }finally{await restored.close()}

 for(const state of ['live','paused','live','archived','paused','live','draft']){
   const result=await db.query('update course_lessons set publication_state=$1 where id=$2 returning is_published,video_external_id',[state,lid]);
   assert.deepEqual(result.rows,[{is_published:state==='live',video_external_id:'first'}]);
   assert.deepEqual(await retained(),before);
 }
 const reserve=(ticket:string)=>db.query('select reserve_course_upload($1,$2) n',[lid,ticket]);
 await db.exec('set role authenticated');
 await assert.rejects(reserve('ticket'),/permission denied/);
 await db.exec('reset role');
 assert.deepEqual((await reserve('ticket')).rows,[{n:3}]);
 assert.deepEqual((await reserve('other')).rows,[{n:4}]);
 assert.deepEqual((await reserve('ticket')).rows,[{n:3}]);
 assert.deepEqual((await db.query('select video_external_id from course_lessons where id=$1',[lid])).rows,[{video_external_id:'first'}]);
 const archived=crypto.randomUUID();
 await db.query("insert into course_video_versions(id,lesson_id,version_number,video_provider,status,playback_id,mux_asset_id,retired_at) values ($1,$2,5,'mux','retired','ancient','oldasset',now()-interval '1 year')",[archived,lid]);
 await flag(archived);
 await assert.rejects(flag(archived),/stale archive/);
 await flag(archived,false);
 await flag(archived);
 await swap(archived,'first');
 assert.deepEqual((await db.query("select status,archive_requested_at from course_video_versions where id=$1",[archived])).rows,[{status:'ready',archive_requested_at:null}]);
 }finally{await db.close()}
});
