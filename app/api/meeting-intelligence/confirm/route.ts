import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getActiveApiUser } from "@/lib/auth/authorization";
import { parseAnalysis } from "@/lib/meeting-intelligence/server";

type SelectedAction = { title?: unknown; dueDate?: unknown; selected?: unknown };

export async function POST(request: Request) {
  const auth = await getActiveApiUser();
  if ("response" in auth) return auth.response;
  if (auth.context.profile.role !== "student") return NextResponse.json({ success: false, error: "STUDENT_ONLY" }, { status: 403 });
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body.intelligenceId !== "string") return NextResponse.json({ success: false, error: "INVALID_CONFIRM_REQUEST" }, { status: 400 });
  const supabase = auth.context.supabase as unknown as SupabaseClient;
  const { data: intelligence, error } = await supabase.from("meeting_intelligence").select("id,meeting_id,student_user_id,analysis,status").eq("id", body.intelligenceId).eq("student_user_id", auth.context.user.id).maybeSingle();
  if (error || !intelligence || intelligence.status !== "draft") return NextResponse.json({ success: false, error: "INTELLIGENCE_NOT_AVAILABLE" }, { status: 400 });
  const analysis = parseAnalysis(intelligence.analysis);
  if (!analysis) return NextResponse.json({ success: false, error: "ANALYSIS_NOT_READY" }, { status: 400 });
  const chosen = Array.isArray(body.actions) ? body.actions.map((a: SelectedAction) => a?.selected === true) : [];
  const result = await supabase.rpc("confirm_study_meeting",{draft:intelligence.id, chosen});
  return result.error ? NextResponse.json({success:false,error:"無法寫入，請重新整理後確認。"},{status:409}) : NextResponse.json({success:true});
}
