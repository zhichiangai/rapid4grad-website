import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
export async function resolveStudentCapabilities(supabase:SupabaseClient) {
  const {data:balance}=await supabase.rpc("personal_audit_balance");
  return {course:{canOpenLearningCenter:true},canUsePdfAudit:typeof balance==="number"};
}
