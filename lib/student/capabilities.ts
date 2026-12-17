import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
export async function resolveStudentCapabilities(supabase:SupabaseClient, _userId:string) {
  void _userId;
  const {data:balance}=await supabase.rpc("personal_audit_balance");
  return {course:{canOpenLearningCenter:true},canUsePdfAudit:typeof balance==="number"};
}
