import test from "node:test";
import assert from "node:assert/strict";
import { isolatedDatabase } from "./isolated-db";

test("workspace ownership, plan caps, archive, revisions and graduation", async () => {
  const db = await isolatedDatabase();
  try {
    const a = crypto.randomUUID(),
      b = crypto.randomUUID();
    await db.exec(`insert into auth.users(id,email,email_confirmed_at) values ('${a}','one@example.invalid',now()),('${b}','two@example.invalid',now());
   insert into entitlements(user_id,product_id,entitlement_type) select '${b}',id,'course_full' from products where slug='student-course-full';`);
    const login = (id: string) =>
      db.exec(
        "reset role;set role authenticated;set request.jwt.claim.sub='" +
          id +
          "';",
      );
    type Workspace = {
      limit: number;
      projects: { id: string }[];
      entries: { id: string; history: unknown[] }[];
      preferences: { reminders: boolean };
    };
    const op = async (name: string, item: object = {}) =>
      (
        await db.query<{ s: Workspace }>("select study_workspace($1,$2) s", [
          name,
          JSON.stringify(item),
        ])
      ).rows[0].s;
    const digest = async () => {
      await db.exec("reset role");
      const rows = (
        await db.query<Record<string, number>>("select * from study_digest()")
      ).rows;
      await login(a);
      return rows;
    };
    await login(a);
    await assert.rejects(
      db.query<Record<string, number>>("select * from study_digest()"),
      /permission denied/,
    );
    await assert.rejects(
      db.query("select * from study_projects"),
      /permission denied/,
    );
    await op("preferences", { degree: "碩士", stage: "寫作", needs: ["簡報"] });
    const project = (await op("project", { title: "A" })).projects[0].id;
    await assert.rejects(op("project", { title: "B" }), /project_limit/);
    await op("project", { id: project, archived: true });
    const active = (await op("project", { title: "B" })).projects[1].id;
    await assert.rejects(
      op("project", { id: project, archived: false }),
      /project_limit/,
    );
    const due = (
      await db.query<{ day: string }>(
        "select ((now() at time zone 'Asia/Taipei')::date+1)::text as day",
      )
    ).rows[0].day;
    await op("meeting", {
      project: active,
      meeting_at: due + "T10:00:00+08:00",
    });
    const draft = crypto.randomUUID();
    await db.exec(`insert into meeting_recordings(meeting_id,student_user_id,source_type) select id,'${a}','transcript' from meetings;
  insert into meeting_intelligence(id,meeting_id,recording_id,student_user_id,transcript_text,analysis)
  select '${draft}',meeting_id,id,'${a}','test','{"summary":"test","decisions":[],"suggestedActions":[{"title":"one"},{"title":"two"}]}' from meeting_recordings;`);
    const confirm = () =>
      db.query("select confirm_study_meeting($1,'[true,false]')", [draft]);
    await confirm();
    await assert.rejects(confirm());
    assert.equal(
      (await db.query("select * from meeting_actions")).rows.length,
      1,
    );
    await db.exec("reset role");
    for (const student of [a, b]) {
      const take = async () =>
        (
          await db.query<{ t: string | null }>(
            "select reserve_meeting($1,'analysis',1,1,2) t",
            [student],
          )
        ).rows[0].t;
      assert.ok(await take());
      assert.equal(Boolean(await take()), student === b);
      assert.equal(await take(), null);
    }
    await login(a);
    await op("meeting", {
      project: active,
      meeting_at: due + "T11:00:00+08:00",
    });
    await op("entry", { project: active, kind: "task", title: "Compare", due });
    const paper = (
      await op("entry", {
        project: active,
        kind: "paper",
        title: "Study",
        state: "Rejected",
      })
    ).entries[0];
    assert.equal(
      (
        await op("entry", {
          project: active,
          id: paper.id,
          state: "Submitted",
          due,
        })
      ).entries[0].history.length,
      1,
    );
    assert.equal((await digest()).length, 0);
    await op("notifications", { graduated: false, reminders: true });
    assert.deepEqual(
      (await digest()).map((x) => [
        x.task_count,
        x.paper_count,
        x.meeting_count,
      ]),
      [[1, 1, 1]],
    );
    assert.equal(
      (await op("notifications", { graduated: true, reminders: true }))
        .preferences.reminders,
      false,
    );
    assert.equal((await digest()).length, 0);
    await login(b);
    assert.equal((await op("read")).projects.length, 0);
    await assert.rejects(
      op("entry", { project: active, kind: "note", title: "x" }),
      /active_project_required/,
    );
    for (let i = 0; i < 10; i++) await op("project", { title: String(i) });
    await assert.rejects(op("project", { title: "11" }), /project_limit/);
  } finally {
    await db.close();
  }
});
