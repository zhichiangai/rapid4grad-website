import { timingSafeEqual } from "node:crypto";
import { Resend } from "resend";
import { createV2AdminClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const auth = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from("Bearer " + process.env.CRON_SECRET);
  if (
    !process.env.CRON_SECRET ||
    auth.length !== expected.length ||
    !timingSafeEqual(auth, expected)
  )
    return new Response(null, { status: 401 });
  const live = process.env.STUDY_REMINDERS === "enabled";
  const from = process.env.STUDY_REMINDER_FROM;
  if (live && (!from || !process.env.RESEND_API_KEY))
    return new Response(null, { status: 503 });
  const mail = live ? new Resend(process.env.RESEND_API_KEY) : null;
  const db = createV2AdminClient();
  const admin = db as unknown as import("@supabase/supabase-js").SupabaseClient;
  const stale = await admin
    .from("meeting_recordings")
    .select("id,student_user_id,meeting_id,storage_path")
    .not("storage_path", "is", null)
    .lt("created_at", new Date(Date.now() - 10800000).toISOString())
    .limit(200);
  for (const row of stale.data ?? []) {
    const prefix = row.student_user_id + "/" + row.meeting_id + "/";
    if (
      !row.storage_path.startsWith(prefix) ||
      !/^[-a-f0-9]+[.][a-z0-9]+$/.test(row.storage_path.slice(prefix.length))
    )
      continue;
    const removed = await admin.storage
      .from("meeting-audio")
      .remove([row.storage_path]);
    if (!removed.error)
      await admin
        .from("meeting_recordings")
        .update({
          storage_path: null,
          raw_audio_deleted_at: new Date().toISOString(),
        })
        .eq("id", row.id)
        .eq("storage_path", row.storage_path);
  }
  const { data, error } = await db.rpc("study_digest", {});
  if (error) return new Response(null, { status: 503 });
  let sent = 0,
    failed = 0;
  if (mail && from)
    for (const { student } of data) {
      const fresh = await db.rpc("study_digest", { recipient: student });
      if (fresh.error) {
        failed++;
        continue;
      }
      const row = fresh.data[0];
      if (!row) continue;
      const { error } = await mail.emails.send(
        {
          from,
          to: row.address,
          subject: "RAPID｜明天的研究安排",
          text: `明天有 ${row.meeting_count} 場 Meeting、${row.task_count} 項任務及 ${row.paper_count} 個投稿期限。\n登入工作台查看 https://rapid4grad.com/dashboard\n可在個人設定關閉提醒或標記已畢業。\nhttps://rapid4grad.com/dashboard?view=settings`,
        },
        { idempotencyKey: "study-" + row.local_day + "-" + student },
      );
      if (error) failed++;
      else sent++;
    }
  return Response.json(
    { dryRun: !live, eligible: data.length, sent, failed },
    { status: failed ? 503 : 200 },
  );
}
