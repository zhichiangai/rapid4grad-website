import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import { isolatedDatabase } from "./isolated-db";

test("Google only except approved QA passwords, including refresh", async () => {
  const db = await isolatedDatabase();
  try {
    const id = "00000000-0000-4000-8000-000000000123";
    const activate = readFileSync("supabase/operations/google_login_activation.sql", "utf8");
    await db.exec("alter table auth.users add column raw_app_meta_data jsonb");
    await assert.rejects(db.exec(activate), /no rows/);
    await db.exec(`insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values
      ('${id}','student-test@rapid4grad.com',now(),'{"provider":"email"}'),
      (gen_random_uuid(),'admin@example.invalid',now(),'{"provider":"google"}'),
      (gen_random_uuid(),'other@example.invalid',now(),'{"provider":"email"}');
      update public.profiles set role='admin' where email='admin@example.invalid';`);
    await db.exec(activate);
    await db.exec(`set role service_role;`);
    assert.equal((await db.query<{id:string}>("select rapid_test_login_id('STUDENT-TEST@rapid4grad.com') as id")).rows[0].id,id);
    await db.exec("set role authenticated");
    await assert.rejects(db.query("select rapid_test_login_id('student-test@rapid4grad.com')"), /permission denied/);
    await db.exec("set role supabase_auth_admin");
    for (const provider of ["email","google"]) {
      const event = {user:{app_metadata:{provider},user_metadata:{provider:"google"}}};
      const result = await db.query<{ok:boolean}>("select not (rapid_google_signup($1::jsonb) ? 'error') ok",[JSON.stringify(event)]);
      assert.equal(result.rows[0].ok,provider==="google");
    }
    for (const tester of [true,false]) {
      for (const method of ["password","oauth","otp","recovery"]) {
        for (const refresh of [false,true]) {
          const claims = {email:"student-test@rapid4grad.com",app_metadata:{provider:"google"},amr:[{method}]};
          const event = {user_id: tester?id:id.replace("123","124"), authentication_method:refresh?"token_refresh":method,claims};
          const result = await db.query<{ok:boolean}>("select rapid_login_policy($1::jsonb) ? 'claims' ok",[JSON.stringify(event)]);
          assert.equal(result.rows[0].ok,method==="oauth" || (method==="password" && tester));
        }
      }
    }
  } finally {
    await db.close();
  }
});
