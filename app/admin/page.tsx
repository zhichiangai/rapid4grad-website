import Link from "next/link";
import { requireAdminContext } from "@/lib/admin/authorization";
import { createAdminClient } from "@/lib/supabase/server";
import { scenarios } from "@/lib/prompt-builder/scenarios";
export default async function AdminHomePage() {
  await requireAdminContext("/admin");
  const { data: d, error } =
    await createAdminClient().rpc("operations_summary");
  if (error || !d)
    return (
      <section>
        <h1 className="text-3xl">營運總覽</h1>
        <p role="alert" className="mt-5 text-amber-200">
          統計尚未就緒，請檢查資料庫更新與權限。其他管理頁仍可從選單進入。
        </p>
      </section>
    );
  const events = d.events ?? {};
  const tools = Object.entries<number>(d.tools ?? {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  return (
    <section className="space-y-8">
      <div>
        <p className="mb-2 text-xs tracking-widest text-cyan-200">
          台北時間 · 今日
        </p>
        <h1 className="text-3xl font-semibold">營運總覽</h1>
      </div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[
          ["今日新學生", d.students, "users"],
          ["累計候補", d.waitlist, "waitlist"],
          ["累計名單", d.leads, "leads"],
          [
            "今日已付款",
            "NT$ " + Number(d.paid).toLocaleString("zh-TW"),
            "orders",
          ],
        ].map(([name, value, path]) => (
          <Link
            key={path}
            href={"/admin/" + path}
            className="rounded-2xl border border-white/10 bg-white/5 p-4 hover:border-cyan-200/50"
          >
            <p className="text-sm text-slate-300">{name} ↗</p>
            <p className="mt-3 break-words text-2xl font-semibold">{value}</p>
          </Link>
        ))}
      </div>
      <div className="rounded-3xl border border-cyan-200/15 bg-cyan-200/5 p-5">
        <h2 className="text-xl font-semibold">近七天 · 診斷與註冊</h2>
        <div className="my-6 grid grid-cols-2 gap-5 sm:grid-cols-3 xl:grid-cols-6">
          {[
            ["visit", "首頁瀏覽"],
            ["start", "開始答題"],
            ["finish", "完成診斷"],
            ["email", "寄出清單"],
            ["tool", "開啟工具"],
            ["signup", "申請註冊"],
          ].map(([k, n]) => (
            <div key={k}>
              <p className="text-sm text-slate-300">{n}</p>
              <p className="mt-2 text-xl text-cyan-100">{events[k] ?? "—"}</p>
            </div>
          ))}
        </div>
        <p className="text-sm text-slate-400">
          完成與開始次數比{" "}
          {events.start
            ? Math.round((100 * (events.finish ?? 0)) / events.start) + "%"
            : "—"}{" "}
          · 依瀏覽器回報次數統計，包含重複操作。— 表示尚無事件。
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-white/10 p-5">
          <h2 className="mb-4 text-lg">近七天 · 常用指令</h2>
          {tools.length
            ? tools.map(([i, n]) => (
                <p key={i} className="flex justify-between py-2">
                  {scenarios[Number(i)][0]}
                  <span>{n} 次</span>
                </p>
              ))
            : "尚無複製紀錄"}
        </div>
        <div className="rounded-2xl border border-white/10 p-5">
          <h2 className="mb-4 text-lg">需要查看</h2>
          <Link className="block py-2 text-cyan-200" href="/admin/orders">
            今日付款失敗 {d.failed} 筆 →
          </Link>
          <Link className="block py-2 text-cyan-200" href="/admin/usage">
            查看 Meeting 與 AI 用量 →
          </Link>
        </div>
      </div>
    </section>
  );
}
