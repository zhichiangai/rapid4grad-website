"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { stamp, eligible, confirmation, type Run } from "@/lib/admin/backups";
import { requestBackup } from "./actions";
const btn = "rounded-xl px-4 py-2.5 font-medium disabled:opacity-40 text-sm";
export default function BackupPanel({
  local,
  online,
  runs,
  now,
}: {
  local: boolean;
  online: boolean;
  runs: Run[];
  now: number;
}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [open, show] = useState(false),
    [date, day] = useState(""),
    [id, pick] = useState(""),
    [input, type] = useState(""),
    [msg, say] = useState("");
  const versions = runs.filter(eligible),
    last = versions[0],
    selected = versions.find((r) => r.id === id);
  const dates = Array.from(
    new Set(versions.map((r) => stamp(r.at).slice(0, 10))),
  );
  const locked =
    !online ||
    busy ||
    runs.some((r) =>
      ["queued", "in_progress", "waiting", "pending", "requested"].includes(
        r.state,
      ),
    );
  function reset() {
    pick("");
    type("");
  }
  function submit(kind: "save" | "restore") {
    start(async () => {
      try {
        say(await requestBackup(kind, kind === "restore" ? id : "", input));
        reset();
        show(false);
        router.refresh();
      } catch {
        say("連線中斷，請重新整理確認結果。");
      }
    });
  }
  const late = last && now - Date.parse(last.at) > 30 * 3600000;
  return (
    <section className="my-6 rounded-3xl border border-cyan-300/20 bg-slate-900 p-5 sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">資料庫備份與還原</h2>
        <button
          className="text-sm text-cyan-300"
          onClick={() => router.refresh()}
        >
          重新整理
        </button>
      </div>
      <p className="mt-2 text-sm text-slate-300">
        {local
          ? "本機演練 · 僅使用模擬資料，關閉服務後清除"
          : online
            ? "Google Drive · 每日預定 03:00（台北） · 依排程紀錄顯示，還原時重驗檔案"
            : "尚未連線至備份服務，請檢查部署與授權。"}
      </p>
      <p className="mt-6 text-xs text-slate-400">
        最近成功備份的啟動時間（台北）
      </p>
      <p className="mt-1 text-xl font-medium tabular-nums">
        {last ? stamp(last.at) : "尚無可確認的備份"}
      </p>
      {late && <p className="text-amber-300">超過 30 小時未完成備份</p>}
      <div className="mt-5 flex flex-wrap gap-2">
        <button
          disabled={locked}
          className={btn + " bg-cyan-300 text-slate-950"}
          onClick={() => submit("save")}
        >
          立即備份
        </button>
        <button
          aria-expanded={open}
          disabled={locked || !last}
          className={btn + " border border-slate-600"}
          onClick={() => {
            reset();
            day(dates[0]);
            show(!open);
            say("");
          }}
        >
          {open ? "取消選擇" : "還原備份版本"}
        </button>
      </div>
      {open && (
        <fieldset
          disabled={busy}
          className="mt-5 space-y-4 rounded-2xl bg-slate-950 p-4"
        >
          <label className="block">
            選擇備份日期
            <select
              className="mt-2 block w-full rounded-xl bg-slate-800 p-3"
              value={date}
              onChange={(e) => {
                day(e.target.value);
                reset();
              }}
            >
              {dates.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </label>
          <p className="text-sm text-slate-400">勾選一份備份（台北時間）</p>
          {versions
            .filter((v) => stamp(v.at).startsWith(date))
            .map((v) => (
              <label
                key={v.id}
                className="flex cursor-pointer gap-3 rounded-xl border border-white/15 p-3 has-[:checked]:border-cyan-300"
              >
                <input
                  type="radio"
                  name="version"
                  checked={id === v.id}
                  onChange={() => {
                    pick(v.id);
                    type("");
                  }}
                />
                {stamp(v.at).slice(11)} · #{v.id}
              </label>
            ))}
          {selected && (
            <>
              <p className="text-sm leading-6 text-amber-200">
                將在隔離環境還原資料庫，驗證後清除副本。正式網站資料保持原狀。備份不含影片和
                Storage 檔案。
              </p>
              <label className="block text-sm">
                請輸入{" "}
                <strong className="select-all text-cyan-200">
                  {confirmation(selected)}
                </strong>{" "}
                確認版本
                <input
                  autoComplete="off"
                  value={input}
                  onChange={(e) => type(e.target.value)}
                  className="mt-2 block w-full rounded-xl bg-slate-800 p-3"
                />
              </label>
              <button
                disabled={locked || input.trim() !== confirmation(selected)}
                className={btn + " bg-amber-200 text-slate-950"}
                onClick={() => submit("restore")}
              >
                確認隔離還原
              </button>
            </>
          )}
        </fieldset>
      )}
      <p role="status" className="mt-3 text-sm text-cyan-200">
        {busy ? "正在處理…" : msg}
      </p>
      {online && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer">執行紀錄（最近 100 次）</summary>
          {runs.map((r) => (
            <div
              key={r.id}
              className="flex flex-wrap justify-between gap-2 border-b border-white/10 py-3"
            >
              <span>
                {stamp(r.at)} ·{" "}
                {r.source ? "還原 #" + r.source : "備份 #" + r.id}
              </span>
              <span>
                {r.state === "success"
                  ? r.source
                    ? "還原驗證通過"
                    : "備份完成"
                  : r.state === "failure"
                    ? "失敗"
                    : r.state}
              </span>
            </div>
          ))}
        </details>
      )}
    </section>
  );
}
