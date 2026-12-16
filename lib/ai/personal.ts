import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/types/database-v2.generated";
import { LabPdfAuditServiceError } from "./quota";
type Client = SupabaseClient<Database>;

export async function getPersonalEligibility(db: Client) {
  const { data, error } = await db.rpc("personal_audit_balance");
  const reason = error
    ? "目前無法查詢個人點數。"
    : data == null
      ? "購課且取得個人點數後即可使用審查。"
      : data <= 0
        ? "目前沒有可用點數。"
        : null;
  return {
    allowed: !reason,
    reason,
    balance: data == null ? null : { remaining: data },
  };
}

async function run(db: Client, action: string, payload: Record<string, Json>) {
  const { data, error } = await db.rpc("personal_audit", { action, payload });
  if (error) {
    if (error.message.includes("personal_limit"))
      throw new LabPdfAuditServiceError(
        "personal_limit",
        "目前沒有可用點數。",
        429,
      );
    throw new LabPdfAuditServiceError(
      "personal_audit_failed",
      "無法完成審查，請稍後查看紀錄。",
      503,
    );
  }
  return data;
}
export async function reservePersonalAudit(
  db: Client,
  payload: Record<string, Json>,
) {
  return (await run(db, "reserve", payload)) as {
    jobId: string;
    created: boolean;
  };
}
export const settlePersonalAudit = (
  db: Client,
  payload: Record<string, Json>,
) => run(db, "settle", payload);
export const refundPersonalAudit = (
  db: Client,
  payload: Record<string, Json>,
) => run(db, "refund", payload);
