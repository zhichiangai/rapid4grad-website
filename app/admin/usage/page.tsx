import { requireAdminContext } from "@/lib/admin/authorization";
import { createAdminClient } from "@/lib/supabase/server";
export default async function Usage() {
  await requireAdminContext("/admin/usage");
  const { data, error } = await createAdminClient().rpc("operations_summary");
  return (
    <section className="space-y-6">
      <h1 className="text-3xl font-semibold">近七天 AI 使用量</h1>
      {error ? (
        <p>無法讀取用量</p>
      ) : (
        <>
          <p>已結算轉錄分鐘　{data?.usage?.minutes ?? "尚無資料"}</p>
          <p>已結算 Meeting 分析次數　{data?.usage?.analysis ?? "尚無資料"}</p>
        </>
      )}
      <p className="text-slate-400">
        成本尚未接入供應商帳單。複製指令不會呼叫外部模型。
      </p>
    </section>
  );
}
