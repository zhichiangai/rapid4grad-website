import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { isolatedDatabase } from "./isolated-db";

test("December migrations roll back atomically and preserve existing personal meetings", async () => {
 const db = await isolatedDatabase("20261216");
 const dir = "supabase/migrations/";
 const scripts = readdirSync(dir).filter(f=>/^2026121[678].*\.sql$/.test(f)).sort();
 assert.equal(scripts.length,10);
 const student=crypto.randomUUID(), other=crypto.randomUUID();
 try {
 await db.exec("insert into auth.users(id,email) values ('"+student+"','one@example.invalid'),('"+other+"','two@example.invalid');insert into meetings(student_user_id,created_by,meeting_at,status) values ('"+student+"','"+student+"',now(),'scheduled')");
 const apply = async () => {
 for (const file of scripts) await db.exec(readFileSync(dir+file,"utf8"));
 };
 await db.exec("begin");
 await apply();
 await db.exec("rollback");
 assert.equal((await db.query<{name:string|null}>("select to_regclass('public.research_events') name")).rows[0].name,null);
 assert.equal((await db.query<{name:string|null}>("select to_regclass('public.study_projects') name")).rows[0].name,null);
 await apply();
 await db.exec("set role authenticated; set request.jwt.claim.sub='"+student+"'");
 assert.equal((await db.query("select * from meetings")).rows.length,1);
 await db.exec("set request.jwt.claim.sub='"+other+"'");
 assert.equal((await db.query("select * from meetings")).rows.length,0);
 await assert.rejects(db.query("select operations_summary()"),/permission denied/);
 await assert.rejects(db.query("select * from free_usage_quotas"),/permission denied/);
 assert.equal((await db.query("select * from labs")).rows.length,0);
 await db.exec("reset role");
 assert.equal((await db.query("select * from meetings")).rows.length,1);
 }finally{await db.close()}
});
