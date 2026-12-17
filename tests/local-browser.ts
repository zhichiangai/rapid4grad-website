import { PGlite } from "@electric-sql/pglite";
import { chromium } from "@playwright/test";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { isolatedDatabase } from "./isolated-db";

async function run() {
  const tools = process.env.RAPID_TOOLS_PREVIEW === "1";
  const origin = tools ? "http://127.0.0.1:34998" : "http://127.0.0.1:34992",
    api = tools ? "http://127.0.0.1:54998" : "http://127.0.0.1:54992";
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
          ? "/admin"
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
        await go("/ai-command");
        assert.ok(p.url().includes("/login"));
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
        await go("/dashboard?view=projects");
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
        await p.getByText(/管理員唯讀預覽/).waitFor();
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
    await db.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
