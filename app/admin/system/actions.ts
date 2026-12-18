"use server";
import { createHash } from "node:crypto";
import { requireAdminContext } from "@/lib/admin/authorization";
import { canRestore, retainedRuns, type Run } from "@/lib/admin/backups";
const path = "/admin/system";
const url =
  "https://api.github.com/repos/zhichiangai/rapid4grad-website/actions/workflows/rapid-backup.yml";
function demo() {
  return (
    !process.env.VERCEL &&
    process.env.RAPID_ENV === "local" &&
    process.env.RAPID_TOOLS_PREVIEW === "1" &&
    process.env.NEXT_PUBLIC_SUPABASE_URL === (process.env.RAPID_QA_SLOT==="2"?"http://127.0.0.1:54999":"http://127.0.0.1:54998")
  );
}
async function call(input?: { source: string; actor: string }) {
  const local = demo();
  const token = process.env.BACKUP_ACTIONS_TOKEN;
  if (
    !local &&
    (!token ||
      process.env.RAPID_ENV !== "production" ||
      process.env.VERCEL_ENV !== "production")
  )
    throw Error();
  const response = await fetch(
    (local ? (process.env.RAPID_QA_SLOT==="2"?"http://127.0.0.1:54999":"http://127.0.0.1:54998") : url) +
      (input ? "/dispatches" : "/runs?branch=main&per_page=100"),
    {
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
      headers: {
        Authorization: "Bearer " + (local ? "local-service" : token),
        "Content-Type": "application/json",
      },
      ...(input
        ? {
            method: "POST",
            body: JSON.stringify({ ref: "main", inputs: input }),
          }
        : {}),
    },
  );
  if (!response.ok) throw Error();
  return response;
}
async function list(): Promise<Run[]> {
  const data = await (await call()).json();
  if (demo()) return data;
  type Event = {
    id: number;
    created_at: string;
    display_title: string;
    conclusion: string | null;
    status: string;
  };
  return retainedRuns(data.workflow_runs.flatMap((e: Event) => {
    const m = /^rapid (daily|manual|restore-(\d+)) /.exec(e.display_title);
    return m
      ? [
          {
            id: String(e.id),
            at: e.created_at,
            source: m[2] || "",
            state: e.conclusion || e.status,
          },
        ]
      : [];
  }));
}
export async function backupStatus() {
  await requireAdminContext(path);
  try {
    return { local: demo(), runs: await list(), online: true };
  } catch {
    return { local: demo(), runs: [] as Run[], online: false };
  }
}
export async function requestBackup(
  kind: "save" | "restore",
  source: string,
  value: string,
) {
  const { user } = await requireAdminContext(path);
  try {
    const runs = await list();
    if (
      runs.some((r) =>
        ["queued", "in_progress", "waiting", "pending", "requested"].includes(
          r.state,
        ),
      )
    )
      return "已有工作執行中，請稍後重新整理。";
    if (kind === "restore") {
      if (!canRestore(runs, source, value))
        return "版本或確認文字不符，請重新選擇。";
    } else if (kind !== "save" || source !== "") return "操作無效";
    const res = await call({
      source,
      actor: createHash("sha256").update(user.id).digest("hex").slice(0, 12),
    });
    if (demo()) return (await res.json()).message as string;
    return "已送出，請稍後重新整理查看執行結果。";
  } catch {
    return "無法確認執行狀態，請先重新整理並檢查執行紀錄。";
  }
}
