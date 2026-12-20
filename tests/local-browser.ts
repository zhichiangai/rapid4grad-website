import { PGlite } from "@electric-sql/pglite";
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { isolatedDatabase } from "./isolated-db";

async function run() {
  const tools = process.env.RAPID_TOOLS_PREVIEW === "1";
  const origin = tools ? (process.env.RAPID_QA_SLOT==="2"?"http://127.0.0.1:34999":"http://127.0.0.1:34998") : "http://127.0.0.1:34992",
    api = tools ? (process.env.RAPID_QA_SLOT==="2"?"http://127.0.0.1:54999":"http://127.0.0.1:54998") : "http://127.0.0.1:54992";
  assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, api);
  const db = await isolatedDatabase();
  const id = crypto.randomUUID(),
    email = "student@example.invalid",
    user = {
      id,
      email,
      role: "authenticated",
      aud: "authenticated",
      app_metadata: {},
      user_metadata: {},
    };
  await db.exec(
    "insert into auth.users(id,email,email_confirmed_at) values ('" +
      id +
      "','" +
      email +
      "',now());set role authenticated;set request.jwt.claim.sub='" +
      id +
      "'",
  );
  const createSession = () => ({
    user,
    access_token: "local.token.qa",
    refresh_token: "local",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    token_type: "bearer",
  });
  const snapshots = new Map<string, Blob>();
  let courseWrites=0;
  const history: import("../lib/admin/backups").Run[] = [];
  async function save(at = new Date()) {
    const key = String(history.length + 1);
    snapshots.set(key, await db.dumpDataDir());
    history.unshift({
      id: key,
      at: at.toISOString(),
      source: "",
      state: "success",
    });
  }
  if (tools) {
    await save(new Date(Date.now() - 86400000));
    await save();
  }
  const catalog=tools?await isolatedDatabase():null;
  const courseId=crypto.randomUUID();
  const demoIds:Record<string,string>={one:crypto.randomUUID(),two:crypto.randomUUID()};
  if(catalog){
    await catalog.query("insert into courses(id,slug,title) values ($1,'demo','測試課程')",[courseId]);
    await catalog.query("insert into course_lessons(id,course_id,slug,title,module_key,access_level,sort_order,video_provider,video_status) values ($1,$3,'one','測試舊片','Research','public_preview',10,'mux','empty'),($2,$3,'two','測試第二單元','Application','public_preview',20,'mux','empty')",[demoIds.one,demoIds.two,courseId]);
    await catalog.query("update course_lessons set video_status='ready',video_external_id='local-demo',video_asset_id='local-asset' where id=$1",[demoIds.two]);
    await catalog.query("insert into course_video_versions(lesson_id,version_number,video_provider,status,playback_id,mux_asset_id) values ($1,1,'mux','ready','local-demo','local-asset')",[demoIds.two]);
  }
  const video=readFileSync('tests/local-preview.webm');
  const server = createServer(async (req, res) => {
    res.setHeader("access-control-allow-origin", origin);
    res.setHeader("access-control-allow-headers", "*");
    res.setHeader(
      "access-control-allow-methods",
      "GET,POST,DELETE,OPTIONS,PATCH",
    );
    res.setHeader("content-type", "application/json");
    if (req.method === "OPTIONS") return res.end();
    const path = new URL(req.url!, api).pathname.split("/").pop();
    if (
      req.headers.host !== new URL(api).host ||
      (req.headers.origin && req.headers.origin !== origin)
    ) {
      res.statusCode = 403;
      res.end();
      return;
    }
    if(path==="local-preview.webm" && tools && req.method==="GET"){
      const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range??"");
      const start=range?Number(range[1]):0;
      const end=range?.[2]?Math.min(video.length-1,Number(range[2])):video.length-1;
      if(start>end){res.writeHead(416);return res.end();}
      res.writeHead(range?206:200,{"Content-Type":"video/webm","Accept-Ranges":"bytes","Content-Length":end-start+1,...(range?{"Content-Range":"bytes "+start+"-"+end+"/"+video.length}:{})});
      return res.end(video.subarray(start,end+1));
    }
    if (
      (path === "preview" || path === "admin-preview") &&
      process.argv.includes("--preview")
    ) {
      res.setHeader(
        "set-cookie",
        "sb-127-auth-token=base64-" +
          Buffer.from(
            JSON.stringify(
              path === "admin-preview"
                ? { ...createSession(), access_token: "local.admin.qa" }
                : createSession(),
            ),
          ).toString("base64url") +
          "; Path=/; SameSite=Lax; Max-Age=3600",
      );
      const page =
        path === "admin-preview"
          ? (new URL(req.url!, api).searchParams.get("view")==="analytics" ? "/admin/course?view=analytics" : "/admin")
          : new URL(req.url!, api).searchParams.get("tool") === "0"
            ? "/dashboard/ai-command?tool=0"
            : "/dashboard";
      res.writeHead(302, { location: origin + page });
      res.end();
      return;
    }
    let raw = "";
    for await (const c of req) raw += c;
    const b = JSON.parse(raw || "{}");
    const adminDemo = req.headers.authorization === "Bearer local.admin.qa";
    const send = (v: unknown) => res.end(JSON.stringify(v));
    try {
      if (
        tools &&
        req.headers.authorization === "Bearer local-service" &&
        !req.headers.origin
      ) {
        if(path==="courses")return send([{id:"demo",title:"測試課程",slug:"demo",is_published:false}]);
        if(catalog&&path==="order_course"){
          if(b.cid!=="demo"){res.statusCode=400;return send({message:"invalid demo"});}
          const ids=(keys:string[])=>keys.map(key=>demoIds[key]);
          await catalog.query("select order_course($1,$2,$3,$4,$5)",[courseId,ids(b.expected),ids(b.desired),b.prior,b.modules]);
          return send(null);
        }
        if(catalog&&path==="course_lessons"){
          const filters=new URL(req.url!,api).searchParams;
          if(req.method==="POST" && process.argv.includes("--verify")){
            const draft=await catalog.query("insert into course_lessons(course_id,slug,title,module_key,access_level,sort_order,video_provider,video_status,is_published) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id,updated_at,sort_order",[courseId,b.slug,b.title,b.module_key,b.access_level,b.sort_order,b.video_provider,b.video_status,b.is_published]);
            return send(draft.rows[0]);
          }
          if(req.method==="PATCH"){
            const slug=filters.get("id")?.slice(3);
            const stamp=filters.get("updated_at")?.slice(3);
            if(!slug||!stamp||(filters.has("course_id")&&filters.get("course_id")!=="eq.demo")){res.statusCode=400;return send({message:"missing demo filter"});}
            const result=await catalog.query(`update course_lessons set title=coalesce($1,title),
              description=coalesce($2,description),publication_state=coalesce($6,publication_state),
              is_published=coalesce($7,is_published),pause_reason=$8
              where course_id=$3 and slug=$4 and updated_at=$5 returning slug as id`,
              [b.title??null,b.description??null,courseId,slug,stamp,b.publication_state??null,b.is_published??null,b.pause_reason??null]);
            if(result.rows.length)courseWrites++;
            if(process.argv.includes("--verify"))console.log("CHECK affected lessons",result.rows.length);
            return send(result.rows[0]??null);
          }
          const rows=(await catalog.query<{slug:string;stamp:string}>("select *,updated_at::text as stamp from course_lessons where course_id=$1 order by sort_order",[courseId])).rows.map(row=>({...row,updated_at:row.stamp,id:row.slug,course_id:"demo"}));
          const key=new URL(req.url!,api).searchParams.get("id")?.slice(3);
          if(filters.get("order")==="sort_order.desc")rows.reverse();
          const matches=rows.filter(row=>(!key||row.id===key)&&(!filters.has("slug")||filters.get("slug")==="eq."+row.slug)).slice(0,Number(filters.get("limit")??rows.length));
          return send(req.headers.accept?.includes("vnd.pgrst.object")?matches[0]:matches);
        }
        if(path==="course_video_versions")return send([{id:"v2",lesson_id:"one",video_provider:"mux",playback_id:"local-demo",version_number:2,status:"retired",retired_at:"2026-12-15",created_at:"2026-12-02",has_snapshot:true,handout_snapshot:"pdf",material_snapshot:null},{id:"v1",lesson_id:"one",video_provider:"mux",playback_id:null,version_number:1,status:"ready",created_at:"2026-12-01"}]);
        if(path==="course_learning_rollup") {
          // Exercise both the summary and the fallback on a failed period query.
          if(b.p_since) {res.statusCode=503;return send({message:"test fallback"});}
          return send([{lesson_id:"one",learners:2,finished:1,starts:3,completed:1,
            avg_seconds:38,r50:1,r80:1,r95:1,feedback:1}]);
        }
        if(path==="course_view_sessions"){
          const row={lesson_id:"one",user_id:"demo-a",duration_seconds:100,last_position_seconds:98,max_position_seconds:98,watch_time_seconds:98,completed_at:"2026-01-01",created_at:"2026-01-01"};
          const recent={...row,completed_at:null,created_at:new Date().toISOString(),last_position_seconds:8,max_position_seconds:8,watch_time_seconds:8};
          const since=new URL(req.url!,api).searchParams.get("created_at")?.slice(4);
          return send([row,recent,{...recent,user_id:"demo-b"}].filter(r=>!since||Date.parse(r.created_at)>=Date.parse(since)));
        }
        if(path==="course_questions")return send([{id:"qa",lesson_id:"one",video_version_id:"v1",timestamp_seconds:83,kind:"question",status:"open",body:"測試舊版問題"}]);
        if(path==="course_watch_segments")return send([]);
        if(path==="course_switches")return send([]);
        if(path==="lesson_handouts")return send([{id:"pdf",title:"測試講義",bytes:5000}]);
        if(path==="version_metrics")return send({v1:{viewers:8,plays:12,bins:[[0,8,3,1]]}});
        if(path==="lesson_storage")return send({assets:1,seconds:90,unknown:0,candidates:0,bytes:5000});
        if (path === "runs") return send(history);
        if (path === "dispatches") {
          const source = b.inputs.source;
          if (!source) {
            await save();
            return send({ message: "本機備份完成" });
          }
          const blob = snapshots.get(source);
          if (!blob) throw Error("missing snapshot");
          const copy = new PGlite({ loadDataDir: blob });
          try {
            await copy.query("select count(*) from public.profiles");
            history.unshift({
              id: String(history.length + 1),
              at: new Date().toISOString(),
              source,
              state: "success",
            });
          } finally {
            await copy.close();
          }
          return send({
            message: "已在獨立資料庫還原並驗證 #" + source + "，副本已清除。",
          });
        }
      }
      if (
        path === "research_events" &&
        req.headers.authorization === "Bearer local-service"
      ) {
        await db.transaction(async (tx) => {
          await tx.exec("set local role postgres");
          await tx.query(
            "insert into research_events(event,scenario) values ($1,$2)",
            [b.event, b.scenario],
          );
        });
        return send(null);
      }
      if (
        path === "operations_summary" &&
        req.headers.authorization === "Bearer local-service"
      ) {
        return send(
          await db.transaction(async (tx) => {
            await tx.exec("set local role postgres");
            return (
              await tx.query<{ summary: unknown }>(
                "select operations_summary() summary",
              )
            ).rows[0].summary;
          }),
        );
      }
      if (path === "user") return send(user);
      if (path === "profiles")
        return send([
          {
            ...user,
            account_status: "active",
            role: adminDemo ? "admin" : "student",
            full_name: "QA",
          },
        ]);
      if (path === "advisor_memories" && process.argv.includes("--verify"))
        return send([
          {
            preference_style: "先確認量測條件",
            common_questions: ["對照組是否一致"],
            custom_notes: "確認單位",
          },
        ]);
      if (path === "study_projects") {
        assert.equal(req.headers.authorization,"Bearer local-service");
        assert.equal(new URL(req.url!,api).searchParams.get("owner"),"eq."+id);
        return send((await db.query<{projects:unknown}>("select study_workspace()->'projects' as projects")).rows[0].projects);
      }
      if(path==="meetings" && req.method==="POST"){
        assert.equal(b.student_user_id,id);
        assert.equal(b.created_by,id);
        await db.query("insert into meetings(student_user_id,created_by,study_project,meeting_at,summary,decisions,status) values ($1,$1,$2,$3,$4,$5,$6)",[id,b.study_project,b.meeting_at,b.summary,b.decisions,b.status]);
        return send(null);
      }
      if (path === "study_workspace")
        return send(
          (
            await db.query<{ s: unknown }>("select study_workspace($1,$2) s", [
              b.op,
              JSON.stringify(b.item),
            ])
          ).rows[0].s,
        );
      if (path === "course_waitlist") {
        if (req.method === "POST")
          await db.query(
            "insert into course_waitlist(student) values($1) on conflict do nothing",
            [b.student],
          );
        if (req.method === "DELETE")
          await db.exec("delete from course_waitlist");
        return send(
          (await db.query("select student from course_waitlist")).rows,
        );
      }
      if (path === "personal_audit_balance") return send(null);
      if (path === "meeting_recordings" && req.method === "POST")
        return send(
          (
            await db.query(
              "insert into meeting_recordings(meeting_id,student_user_id,source_type) values($1,$2,$3) returning id",
              [b.meeting_id, b.student_user_id, b.source_type],
            )
          ).rows[0],
        );
      if (path === "meeting_intelligence") {
        if (req.method === "POST")
          return send(
            (
              await db.query(
                "insert into meeting_intelligence(meeting_id,student_user_id,recording_id,transcript_text) values($1,$2,$3,$4) returning id",
                [
                  b.meeting_id,
                  b.student_user_id,
                  b.recording_id,
                  b.transcript_text,
                ],
              )
            ).rows[0],
          );
        return send(
          (
            await db.query(
              "select * from meeting_intelligence order by created_at desc limit 1",
            )
          ).rows,
        );
      }
      if (path === "meetings")
        return send((await db.query("select * from meetings")).rows);
      send([]);
    } catch (e) {
      console.error(path, (e as Error).message);
      res.statusCode = 400;
      send({ message: "fixture failed" });
    }
  });
  await new Promise<void>((resolve) =>
    server.listen(Number(new URL(api).port), "127.0.0.1", resolve),
  );
  const next = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "start",
      "-H",
      "127.0.0.1",
      "-p",
      new URL(origin).port,
    ],
    { stdio: "inherit", windowsHide: true },
  );
  try {
    if (process.argv.includes("--preview")) {
      console.log("Local demo only. Open " + api + "/preview");
      await new Promise<void>((resolve) => {
        process.once("SIGINT", () => resolve());
        next.once("exit", () => resolve());
      });
      return;
    }
    const browser = await chromium.launch({
      channel: "chrome",
      headless: true,
    });
    try {
      const context = await browser.newContext({
        viewport: { width: 375, height: 812 },
        permissions: ["clipboard-read", "clipboard-write"],
        userAgent: "Mozilla/5.0 Line/13.0",
      });
      await context.route("**/*", (route) =>
        [origin, api].includes(new URL(route.request().url()).origin)
          ? route.continue()
          : route.abort(),
      );
      const p = await context.newPage();
      p.setDefaultTimeout(5500);
      const errors: string[] = [];
      let browserReads=0;
      p.on("request",request=>{
        if(request.url().endsWith("/rpc/study_workspace") && request.postDataJSON()?.op==="read")browserReads++;
      });
      p.on("pageerror", (e) => errors.push(e.message));
      const click = (name: string) =>
        p.getByRole("button", { name, exact: true }).click();
      const width = async () => {
        if (
          await p.evaluate(
            () => document.documentElement.scrollWidth > innerWidth,
          )
        )
          console.log(
            await p.evaluate(() =>
              Array.from(document.querySelectorAll("*"))
                .filter((e) => e.getBoundingClientRect().right > innerWidth)
                .slice(-8)
                .map((e) => [
                  e.tagName,
                  e.className,
                  e.getBoundingClientRect().right,
                ]),
            ),
          );
        assert.ok(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          p.url(),
        );
      };
      const go = async (url: string) => {
        await p.goto(origin + url);
        await p.waitForLoadState("networkidle");
        await width();
      };
      try {
        for (let i = 0; i < 50; i++) {
          if (await fetch(origin).catch(() => null)) break;
          await new Promise((r) => setTimeout(r, 200));
        }
        await go("/");
        await p.getByText(/正在使用內建瀏覽器/).waitFor();
        for(const path of ["/dashboard","/dashboard/meetings"]){
          await go(path);
          assert.equal(new URL(p.url()).pathname,"/login");
          assert.equal(new URL(p.url()).searchParams.get("next"),path);
        }
        await go("/ai-command");
        assert.ok(p.url().includes("/login"));
        await p.getByText("使用 Google 登入", { exact: true }).waitFor();
        assert.equal(await p.locator("input").count(), 0);
        assert.equal((await p.request.post(origin + "/auth/signup", {data:{}})).status(), 410);
        await go("/internal-login");
        assert.equal(await p.locator('input[type="password"]').count(), 1);
        await go("/reset-password");
        assert.ok(p.url().endsWith("/login"));
        assert.equal(
          (
            await p.request.post(origin + "/api/ai-usage", { data: {} })
          ).status(),
          401,
        );
        await go("/course");
        await p.getByText("登入後加入候補").waitFor();
        console.log("PASS mobile, guest gates");
        await context.addCookies([
          {
            name: "sb-127-auth-token",
            value:
              "base64-" +
              Buffer.from(JSON.stringify(createSession())).toString(
                "base64url",
              ),
            url: origin,
          },
        ]);
        await go("/course");
        await click("加入候補名單");
        await p.getByText("已加入候補名單").waitFor();
        await click("取消候補");
        await p.getByText("加入候補名單", { exact: true }).waitFor();
        console.log("PASS waitlist");
        await go("/dashboard");
        await p
          .getByRole("button", { name: "複製指令", exact: true })
          .first()
          .click();
        assert.ok(
          (await p.evaluate(() => navigator.clipboard.readText())).includes(
            "研究",
          ),
        );
        await go("/dashboard?view=settings");
        await p.locator("select[name=degree]").selectOption({ index: 3 });
        await click("下一步");
        await click("下一步");
        await p.locator("select[name=stage]").selectOption({ index: 1 });
        await click("儲存研究背景");
        await p.getByText("已儲存", { exact: true }).first().waitFor();
        const readsBeforeEntry=browserReads;
        await go("/dashboard?view=projects");
        assert.equal(browserReads,readsBeforeEntry,"SSR project entry must not repeat its workspace read in the browser");
        await p.getByRole("heading",{name:"My Project",exact:true}).waitFor();
        console.log("PASS direct student project entry");
        await p.locator("input[name=title]:visible").first().fill("實驗組比較");
        await click("建立專案");
        await p.getByText("Meeting 與會議待辦").click();
        await p.getByLabel("會議日期").fill("2027-01-10");
        await p.getByText("星期日").first().waitFor();
        await p.getByLabel("時段").selectOption("上午");
        await p.getByLabel("小時").selectOption("10");
        await click("新增私人 Meeting");
        await click("整理這次 Meeting");
        const { zipSync, strToU8 } = await import("fflate");
        const wordText = "教授建議補做三組對照";
        const xml =
          '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>' +
          wordText +
          "</w:t></w:r></w:p></w:body></w:document>";
        await p.locator('input[accept=".txt,.docx"]').setInputFiles({
          name: "test.docx",
          mimeType:
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          buffer: Buffer.from(zipSync({ "word/document.xml": strToU8(xml) })),
        });
        await p.getByText(/已匯入正文/).waitFor();
        assert.equal(
          await p.locator("textarea:visible").first().inputValue(),
          wordText,
        );
        console.log("PASS DOCX import");

        await p.locator('input[accept=".txt,.docx"]').setInputFiles({
          name: "notes.txt",
          mimeType: "text/plain",
          buffer: Buffer.from(
            "這是學生自行校對的逐字稿，需要補齊對照組資料及樣本數。",
          ),
        });
        await p.getByText(/已匯入正文/).waitFor();
        assert.ok(
          await p
            .getByRole("button", { name: "AI 分析", exact: true })
            .isDisabled(),
        );
        await p.waitForFunction(() =>
          document.querySelector("textarea")?.value.includes("補齊對照組"),
        );
        const download = p.waitForEvent("download");
        await click("匯出 Word");
        const { readFileSync } = await import("node:fs");
        const { strFromU8, unzipSync } = await import("fflate");
        const file = await (await download).path();
        assert.ok(
          strFromU8(
            unzipSync(readFileSync(file))["word/document.xml"],
          ).includes("補齊對照組"),
        );
        console.log("PASS Word export");
        await click("只儲存文字");
        await p.getByText("已儲存逐字稿").waitFor();
        await width();
        console.log("PASS onboarding, project, meeting, TXT, consent");
        await p.getByText("＋ 新增研究紀錄").click();
        await p.locator("input[name=title]:visible").first().fill("完成對照圖");
        await click("新增待辦");
        await p.getByText("完成對照圖", { exact: true }).first().waitFor();
        await click("複製每週報告草稿");
        assert.ok(
          (await p.evaluate(() => navigator.clipboard.readText())).includes(
            "完成對照圖",
          ),
        );
        console.log("PASS weekly draft");
        await click("看板");
        await width();
        await p.getByRole("link",{name:/所有 Meeting/}).first().click();
        await p.locator("article").filter({hasText:"私人研究紀錄"}).first().waitFor();
        await p.getByRole("combobox",{name:"研究專案"}).waitFor();
        await click("調整時間");
        await p.getByRole("button",{name:"確認改期"}).waitFor();
        await click("取消修改");
        await click("補登會議紀錄");
        await p.getByLabel("會議日期").fill("2024-01-01");
        await p.getByText("星期一",{exact:true}).waitFor();
        await p.getByLabel("討論摘要",{exact:false}).fill("測試補登");
        await p.getByRole("combobox",{name:"研究專案"}).selectOption({label:"實驗組比較"});
        await click("儲存會議紀錄");
        await p.getByText("✓ 已補登至 Meeting 歷史").waitFor();
        await p.locator("article").filter({hasText:"測試補登"}).getByText("實驗組比較",{exact:true}).waitFor();
        await click("安排下次 Meeting");
        await go("/dashboard?view=projects");
        await click("封存專案");
        await p.getByText("進行中 0 / 1",{exact:true}).waitFor();
        await p.getByLabel("查看封存").check();
        await click("重新啟用");
        await p.getByText("已重新啟用，現在可以繼續編輯專案。").waitFor();
        assert.equal(await p.getByLabel("查看封存").isChecked(),false);
        await p.getByRole("link",{name:/所有 Meeting/}).click();
        await p.getByRole("combobox",{name:"研究專案"}).selectOption({label:"實驗組比較"});
        console.log("PASS project reactivation, Meeting selector, historical record and reschedule controls");
        await go("/dashboard?view=papers");
        await p.getByText("＋ 新增投稿").click();
        await p.locator("input[name=title]:visible").first().fill("測試投稿");
        await click("新增期刊投稿");
        await p.getByText("測試投稿", { exact: true }).first().waitFor();
        await width();
        await go("/dashboard?view=settings");
        await p.getByLabel("接收研究提醒信").click();
        await p.getByText("已儲存", { exact: true }).first().waitFor();
        assert.ok(await p.getByLabel("接收研究提醒信").isChecked());
        p.once("dialog", (d) => d.accept());
        await click("我畢業了");
        await p.getByText("恢復在學", { exact: true }).waitFor();
        assert.ok(await p.getByLabel("接收研究提醒信").isDisabled());
        console.log("PASS tasks, board, journal, graduation");
        await go("/");
        await p.getByText("免費做研究狀態診斷").click();
        for (const [j, answer] of [
          "碩士三年級以上",
          "蒐集、創作或分析資料",
          "知道，也有具體計畫",
          "能摘要，難以比較",
          "還沒開始討論",
          "尚未進入這個階段",
          "文獻太多，整理不完",
        ].entries()) {
          await click(answer);
          await click(j === 6 ? "查看行動清單" : "下一題");
        }
        await p.getByText("整理文獻之間的關係").waitFor();
        assert.equal(
          await p.getByText("用 AI 指令接著做 →").getAttribute("href"),
          "/dashboard/ai-command?tool=1",
        );
        await width();
        await p.getByText("用 AI 指令接著做 →").click();
        await p
          .getByRole("article", { name: "讀完論文抓研究缺口" })
          .locator("textarea")
          .waitFor();
        console.log("PASS diagnosis and recommendation");
        await go("/dashboard/course");
        await p.getByRole("link",{name:/查看課程與候補資訊/}).waitFor();
        assert.equal(await p.locator("video").count(),0);
        await go("/dashboard/guide");
        await p.getByRole("link",{name:"← 回工作台"}).waitFor();
        await p.getByRole("link",{name:/閱讀免費教材/}).click();
        await p.waitForURL("**/dashboard/guide/resources");
        await p.locator("nav#student-workspace-menu").waitFor({state:"attached"});
        await p.setViewportSize({width:375,height:812});
        await click("選單");
        await p.getByRole("button",{name:"關閉選單"}).press("Escape");
        await p.locator("nav#student-workspace-menu").waitFor({state:"hidden"});
        const early = await context.newPage();
        try {
          early.setDefaultTimeout(5500);
          await early.setViewportSize({width:375,height:812});
          await early.route("**/*.js*",route=>route.abort());
          await early.goto(origin+"/dashboard/guide");
          const nav=early.locator("nav#student-workspace-menu");
          await early.getByRole("button",{name:"選單",exact:true}).click();
          await nav.getByRole("link",{name:"Meeting",exact:true}).waitFor();
          await early.getByRole("button",{name:"關閉選單",exact:true}).click();
          await nav.waitFor({state:"hidden"});
          console.log("PASS native first menu without external JS");
        } finally { await early.close(); }
        await go("/dashboard/advisor-profile");
        await p.getByRole("heading",{name:"指導偏好",exact:true}).waitFor();
        await p.getByRole("button",{name:"儲存指導偏好"}).waitFor();
        await go("/account/security");
        await p.getByRole("link",{name:"← 回工作台"}).waitFor();
        console.log("PASS student guide, resources, advisor settings and account navigation");
        await go("/guide");
        await p.getByText("文章區籌備中。").waitFor();
        await db.exec(
          "update meetings set summary='下週比較三組量測條件' where lab_id is null",
        );
        await go("/dashboard/ai-command?tool=0");
        await click("更多選項");
        await click("收藏Meeting 簡報防電");
        await click("複製連結");
        assert.ok(
          (await p.evaluate(() => navigator.clipboard.readText())).endsWith(
            "?tool=0",
          ),
        );
        await p.reload();
        await p.locator('button[aria-pressed="true"]').first().waitFor();
        console.log("PASS empty article area, favorites and deep link");
        await p.locator("textarea:visible").first().fill("實驗組比較");
        const row = p.getByRole("article", { name: "Meeting 簡報防電" });
        const copyPrompt = row.getByRole("button", {
          name: "複製指令",
          exact: true,
        });
        const readClip = () => p.evaluate(() => navigator.clipboard.readText());
        assert.equal(await copyPrompt.count(), 1);
        assert.equal(await p.locator("#pack").count(), 0);
        await copyPrompt.click();
        assert.ok(
          (await p.evaluate(() => navigator.clipboard.readText())).includes(
            "實驗組比較",
          ),
        );
        const brief = await readClip();
        await row.locator("textarea").fill("比較兩首現代詩的敘事視角");
        const prompts = new Set<string>();
        for (let n = 0; n < 4; n++) {
          await p.getByLabel("慣用 AI").selectOption({ index: n });
          await copyPrompt.click();
          const t = await readClip();
          assert.ok(t.includes("現代詩") && !t.includes("對照組"));
          prompts.add(t);
        }
        assert.equal(prompts.size, 4);
        await p.getByLabel("慣用 AI").selectOption({ index: 0 });
        await row.locator("textarea").fill("實驗組比較");
        await click("加入背景");
        await click("研究待辦");
        await row.getByRole("button", { name: /^完成對照圖/ }).click();
        await copyPrompt.click();
        assert.ok((await readClip()).includes("完成對照圖"));
        await click("移除完成對照圖");
        await click("加入背景");
        await click("研究背景");
        await row.getByRole("button", { name: /^實驗組比較/ }).click();
        await click("移除實驗組比較");
        await click("加入背景");
        await click("教授偏好");
        await row.getByRole("button", { name: /先確認量測條件/ }).click();
        await click("加入背景");
        await click("Meeting 摘要");
        await row
          .getByRole("button", { name: /下週比較三組量測條件/ })
          .first()
          .click();
        await copyPrompt.click();
        const attached = await readClip();
        assert.ok(
          attached.includes("對照組是否一致") &&
            attached.includes("下週比較三組量測條件") &&
            !attached.includes("補齊對照組資料"),
        );
        await click("移除教授偏好");
        await row.getByRole("button", { name: /^移除Meeting/ }).click();
        await copyPrompt.click();
        assert.equal(await readClip(), brief);
        await click("更多選項");
        await p.keyboard.press("Escape");
        assert.equal(await row.getByText("複製連結").count(), 0);
        console.log(
          "PASS project, task, advisor, Meeting summary without transcript, removal, escape",
        );
        await click("深度分析");
        await p.getByLabel("慣用 AI").selectOption({ label: "Gemini" });
        await copyPrompt.click();
        const all = await readClip();
        assert.ok(
          all.includes("實驗組比較") &&
            all.includes("Gemini") &&
            all.includes("【5 / 5】"),
        );
        await click("預覽");
        // Windows clipboard uses CRLF, DOM text uses LF.
        assert.equal(
          await row.locator("pre").textContent(),
          all.replace(/\r\n/g, "\n"),
        );
        await p.getByLabel("分析範圍").selectOption("2");
        await copyPrompt.click();
        const step = await readClip();
        assert.ok(step.includes("模擬教授追問") && !step.includes("【5 / 5】"));
        await width();
        await click("更多選項");
        await click("收合自訂");
        await copyPrompt.click();
        assert.equal(await readClip(), step);
        await row.getByRole("button", { name: /自訂/ }).click();
        await click("快速指令");
        await p.getByLabel("慣用 AI").selectOption({ label: "ChatGPT" });
        await copyPrompt.click();
        assert.equal(await readClip(), brief);
        await click("更多選項");
        await click("進階 · Agent 執行包");
        await copyPrompt.click();
        assert.ok((await readClip()).includes("實驗組比較"));
        await width();
        await click("更多選項");
        await click("重設本項內容");
        await copyPrompt.click();
        assert.ok(!(await readClip()).includes("實驗組比較"));
        console.log(
          "PASS single copy action, five-step, preview, selection, collapse, agent, reset",
        );
        await p.setViewportSize({ width: 1440, height: 960 });
        await go("/dashboard");
        assert.equal((await p.goto(origin + "/admin"))?.status(), 403);
        await p.getByRole("link", { name: "回研究工作台 →" }).click();
        await p.waitForURL(origin + "/dashboard");
        await p.locator("h1").first().waitFor();
        for (const route of [
          "/professor/dashboard",
          "/api/labs",
          "/api/professor/ai",
          "/admin/labs",
        ]) {
          const response = await p.request.get(origin + route, {
            maxRedirects: 0,
          });
          assert.ok([404, 403].includes(response.status()), route);
        }
        await context.addCookies([
          {
            name: "sb-127-auth-token",
            value:
              "base64-" +
              Buffer.from(
                JSON.stringify({
                  ...createSession(),
                  access_token: "local.admin.qa",
                }),
              ).toString("base64url"),
            url: origin,
          },
        ]);
        await go("/");
        await p.getByRole("link", { name: "營運控制台" }).click();
        await p.getByText("近七天 · 常用指令").waitFor();
        await p.getByText("Meeting 簡報防電").first().waitFor();
        await width();
        await go("/dashboard");
        await p.getByText(/管理員體驗 · 專案/).waitFor();
        await p.getByRole("link",{name:/比較兩篇文獻的核心觀點/}).first().click();
        await p.getByText(/新增專案/).first().click();
        await p.getByLabel("專案名稱").first().fill("管理員隔離專案");
        await click("建立專案");
        await p.getByText(/管理員隔離專案/).first().waitFor();
        console.log("PASS interactive admin project");
        await go("/dashboard/meetings");
        await p.getByText(/管理員體驗/).waitFor();
        await p.getByLabel("會議紀錄").fill("隔離測試");
        await click("移除範例");
        assert.equal(await p.getByLabel("會議紀錄").count(),0);
        console.log("PASS isolated admin Meeting");
        await go("/admin");
        await p.setViewportSize({ width: 375, height: 812 });
        await click("選單");
        await p.getByText("會員與點數").first().waitFor();
        await width();
        for (const page of [
          "users",
          "leads",
          "usage",
          "orders",
          "system",
          "waitlist",
          "previews",
          "course",
          "entitlements",
          "action-logs",
          "templates",
        ]) {
          await go("/admin/" + page);
          assert.ok(p.url().includes("/admin/" + page));
          if(page==="course"){
            await p.getByRole("heading",{name:"測試舊片"}).waitFor();
            await p.getByRole("link",{name:/新增課程影片/}).click();
            await p.getByRole("heading",{name:"新增課程影片"}).waitFor();
            assert.equal(await p.locator('input[name="lessonId"]').inputValue(),"");
            assert.equal(await p.locator('input[name="title"]').inputValue(),"");
            assert.equal(await p.locator('select[name="accessLevel"]').inputValue(),"full_course");
            console.log("PASS new lesson isolation");
            await go("/admin/course");
            await p.getByText(/調整單元順序/).first().click();
            const mod=p.getByLabel("測試舊片 的模組");
            await mod.selectOption("Application");
            await p.getByText("尚未儲存",{exact:true}).waitFor();
            assert.equal(await mod.inputValue(),"Application");
            await p.getByRole("button",{name:"取消調整"}).click();
            assert.equal(await mod.inputValue(),"Research");
            await p.locator("div[draggable=true]").filter({hasText:"測試舊片"}).dragTo(p.locator("div[draggable=true]").filter({hasText:"測試第二單元"}));
            assert.equal(await mod.inputValue(),"Application");
            await p.getByRole("button",{name:"取消調整"}).click();
            await mod.selectOption("Application");
            await p.getByRole("button",{name:"儲存排序"}).click();
            await p.getByText(/調整單元順序/).first().waitFor();
            await p.waitForFunction(()=>document.querySelector("details div[draggable]")?.textContent?.includes("測試第二單元"));
            await p.reload();
            await p.getByText(/調整單元順序/).first().click();
            assert.equal(await mod.inputValue(),"Application");
            assert.match(await p.locator("div[draggable=true]").first().innerText(),/測試第二單元/);
            console.log("PASS cross module selector, drag, cancellation and SQL persistence");
            await p.getByText("批次新增影片",{exact:true}).click();
            await p.locator('input[type=file][multiple]').setInputFiles(
              ["R10_文獻_v2.mp4","R02_題目.mp4","A01_範例.mp4"].map(name=>({name,mimeType:"video/mp4",buffer:Buffer.from([0])})));
            const names=p.locator('input[aria-label="單元標題"]');
            await names.nth(2).waitFor();
            assert.deepEqual(await names.evaluateAll(nodes=>nodes.map(node=>(node as HTMLInputElement).value)),["範例","題目","文獻"]);
            assert.equal(await p.locator('select[aria-label="模組"]').first().inputValue(),"A");
            await p.getByRole("button",{name:"移出佇列"}).first().click();
            assert.equal(await names.first().inputValue(),"題目");
            console.log("PASS local batch numeric order, title, module and removal");
            const tickets:string[]=[],puts:string[]=[];
            const endpoint="**/api/admin/course/lessons/*/upload";
            await p.route(endpoint,route=>{
              tickets.push(new URL(route.request().url()).pathname.split("/").at(-2)!);
              const uploadId="ticket-"+tickets.length;
              return route.fulfill({json:{success:true,uploadId,uploadUrl:"/qa-put/"+uploadId}});
            });
            await p.route("**/qa-put/*",route=>{
              puts.push(route.request().method());
              return route.fulfill({status:puts.length===1?503:200,body:""});
            });
            await p.route("**/api/admin/course/lessons/*/status?*",route=>{
              const url=new URL(route.request().url());
              const uploadId=url.searchParams.get("upload");
              return route.fulfill({json:{success:true,uploadId,status:"ready"}});
            });
            await click("上傳未完成項目");
            await p.getByText("失敗，請重試",{exact:true}).waitFor();
            await p.locator("details span").filter({hasText:/^可預覽$/}).first().waitFor();
            await click("上傳未完成項目");
            await p.locator("details span").filter({hasText:/^可預覽$/}).nth(1).waitFor();
            assert.deepEqual(puts,["PUT","PUT","PUT"]);
            assert.equal(tickets.length,3);
            assert.notEqual(tickets[0],tickets[1]);
            assert.equal(tickets[0],tickets[2]);
            const drafts=await catalog!.query<{id:string}>("select id from course_lessons where title in ('題目','文獻') and access_level='full_course' and not is_published order by title");
            assert.deepEqual(drafts.rows.map(r=>r.id).sort(),tickets.slice(0,2).sort());
            await catalog!.query("delete from course_lessons where id in ($1,$2)",tickets.slice(0,2));
            await p.unroute(endpoint);
            await p.unroute("**/qa-put/*");
            await p.unroute("**/api/admin/course/lessons/*/status?*");
            console.log("PASS batch retry reused draft and skipped successful lesson, local HTTP doubles");
            await p.getByRole("link",{name:"影片版本",exact:true}).first().click();
            await p.getByRole("link",{name:/測試舊片.*查看版本詳情/}).click();
            await p.getByText(/本機示範資料，沒有實際影片/).waitFor();
            await p.getByText(/8 人觀看/).waitFor();
            await p.locator("#version-v1").getByText("觀看與跳轉熱區").click();
            await p.getByText(/回看 3 · 跳過 1/).waitFor();
            await p.getByText(/PDF 講義與歷史版本/).click();
            await p.getByRole("link",{name:/測試講義/}).waitFor();
            await click("選用此份");
            await p.getByText(/講義檔案無法核實，原設定已保留/).waitFor();
            console.log("PASS version metrics, handout history and unavailable PDF guard");
            await go("/admin/course?view=analytics");
            assert.equal(await p.locator('input[name="lessonId"]').count(),0);
            const report=p.locator("tbody tr").filter({hasText:"測試舊片"}).first();
            await report.getByText("33%",{exact:true}).waitFor();
            assert.equal(await report.locator("td").nth(3).innerText(),"50%");
            await p.getByRole("link",{name:"近 7 天"}).click();
            await p.locator("a[aria-current=page]").filter({hasText:"近 7 天"}).waitFor();
            assert.equal(await report.locator("td").nth(3).innerText(),"0%");
            console.log("PASS learner vs playback completion and period filter");
            await go("/admin/course?view=questions");
            await p.getByRole("link",{name:/從提問時間預覽原版/}).click();
            await p.getByText(/提問時間 1:23.*原版目前無法播放/).waitFor();
            assert.equal(new URL(p.url()).searchParams.get("preview"),"v1");
            console.log("PASS original version, question time and unavailable media");
            await go("/admin/course?view=versions");
            await p.getByRole("link",{name:/測試舊片.*V2.*預覽與管理/}).click();
            await p.getByText("將還原當時的講義與教材連結").waitFor();
            const video=p.locator("video").first();
            await video.evaluate(async el=>{await (el as HTMLVideoElement).play()});
            await p.waitForFunction(()=> (document.querySelector("video")?.currentTime??0)>0.4);
            await video.evaluate(el=>(el as HTMLVideoElement).pause());
            assert.equal(await p.getByRole("button",{name:"回復此版本"}).isDisabled(),true);
            console.log("PASS local WebM playback, pause, historical PDF summary and blocked demo switch");
            p.on("response",r=>{if(r.request().method()==="POST"&&new URL(r.url()).pathname==="/admin/course")console.log("CHECK lesson response",r.status());});
            const other=await context.newPage();
            try{
              const editUrl="/admin/course?edit=one";
              await go(editUrl);
              await other.goto(origin+editUrl,{waitUntil:"networkidle"});
              await other.locator("input[name=title]").fill("舊分頁尚未儲存的內容");
              await p.locator("input[name=title]").fill("新分頁已儲存的內容");
              await click("儲存變更");
              await p.waitForURL(/message=saved/);
              await other.getByRole("button",{name:"儲存變更",exact:true}).click();
              await other.getByText(/其他分頁已更新/).waitFor({timeout:6000});
              assert.equal(await other.locator("input[name=title]").inputValue(),"舊分頁尚未儲存的內容");
              await p.reload();
              assert.equal(await p.locator("input[name=title]").inputValue(),"新分頁已儲存的內容");
              console.log("PASS concurrent admin edits protect saved and unsaved titles");
            }finally{await other.close()}
            await go("/admin/course?edit=two");
            await p.locator('input[name="title"]').press("Enter");
            await p.waitForURL(/message=saved/);
            await p.getByRole("button",{name:"發布課程",exact:true}).waitFor();
            let submissions=0;
            p.on("request",req=>{
              if(req.method()==="POST" && new URL(req.url()).pathname==="/admin/course" && req.headers()["next-action"])submissions++;
            });
            for(const [label,expected] of [["發布課程","live"],["暫停上架","paused"],["恢復上架","live"],["封存","archived"],["恢復為暫停上架","paused"],["恢復上架","live"],["取消發布","draft"]]){
              console.log("CHECK publication",label,expected);
              const before=courseWrites,requests=submissions;
              await p.getByRole("button",{name:label,exact:true}).evaluate(el=>{
                const button=el as HTMLButtonElement;
                button.click();button.click();button.click();
              });
              await p.locator('input[name="publicationState"][value="'+expected+'"]').waitFor({state:"attached"});
              await p.waitForLoadState("networkidle");
              assert.equal(courseWrites-before,1,label+" write count");
              assert.equal(submissions-requests,1,label+" submission count");
              const result=await catalog!.query("select publication_state,is_published,video_external_id from course_lessons where id=$1",[demoIds.two]);
              assert.deepEqual(result.rows,[{publication_state:expected,is_published:expected==="live",video_external_id:"local-demo"}]);
            }
            console.log("PASS triple click single request and write per action, Enter saves only, publish, pause, resume, archive, restore paused, unpublish");
          }
          if (page === "system") {
            await click("還原備份版本");
            await p.getByLabel("選擇備份日期").selectOption({ index: 1 });
            await p.getByRole("radio").check();
            await p
              .getByRole("textbox")
              .fill(await p.locator("fieldset strong").innerText());
            await click("確認隔離還原");
            await p.getByText(/已在獨立資料庫還原並驗證 #1/).waitFor();
            await click("立即備份");
            await p.getByText("本機備份完成").waitFor();
            console.log("PASS backup and isolated restore by date");
          }
          assert.ok(
            !/Application error|Internal Server Error/.test(
              await p.locator("body").innerText(),
            ),
            page,
          );
        }
        console.log(
          "PASS retired routes, admin-only metrics, desktop and mobile navigation",
        );
        await go("/");
        assert.deepEqual(errors, []);
        console.log("PASS prompt, desktop");
      } catch (e) {
        console.error(
          p.url(),
          (await p.locator("body").innerText()).slice(-550),
          errors,
        );
        throw e;
      }
    } finally {
      await browser.close();
    }
  } finally {
    next.kill();
    server.close();
    await catalog?.close();
    await db.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
