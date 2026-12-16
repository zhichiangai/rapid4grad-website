import BackupPanel from "./BackupPanel";
import { backupStatus } from "./actions";
import { requireAdminContext } from "@/lib/admin/authorization";
import { getRuntimeDiagnostics } from "@/lib/runtime/environment";
import { createAdminClient } from "@/lib/supabase/server";
export default async function System() {
  await requireAdminContext("/admin/system");
  const { environment, gitSha } = getRuntimeDiagnostics();
  const { error } = await createAdminClient().rpc("operations_summary");
  const services = [
    ["網站環境", environment],
    ["程式版本", gitSha],
    ["營運統計", error ? "讀取失敗" : "可讀取"],
    ["課程結帳", process.env.COURSE_CHECKOUT_MODE ?? "未設定"],
    ["研究提醒", process.env.STUDY_REMINDERS ?? "未設定"],
    ["郵件金鑰", process.env.RESEND_API_KEY ? "已設定" : "未設定"],
    [
      "影片金鑰",
      process.env.MUX_TOKEN_ID && process.env.MUX_TOKEN_SECRET
        ? "已設定"
        : "未設定",
    ],
  ];
  return (
    <section>
      <h1 className="text-3xl font-semibold">系統狀態</h1>
      <p className="my-5 text-sm text-slate-400">
        此處僅檢查設定與統計連線，不會寄信或執行交易。
      </p>
      <BackupPanel {...await backupStatus()} now={Date.now()} />
      <dl>
        {services.map(([label, val]) => (
          <div
            className="flex justify-between border-b border-white/10 py-4"
            key={label}
          >
            <dt>{label}</dt>
            <dd className="text-cyan-200">{val}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
