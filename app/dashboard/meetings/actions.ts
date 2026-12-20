"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireActiveUser } from "@/lib/auth/authorization";
import { parseTaipeiDateTimeLocal } from "@/lib/meetings/meeting-time";
import { isNonEmptyMeetingSummary } from "@/lib/meetings/meeting-domain";


export type MeetingActionState = { status: "idle" | "success" | "error"; message: string };
const initialState: MeetingActionState = { status: "idle", message: "" };

function text(formData: FormData, key: string, max: number) {
  const value = formData.get(key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length <= max ? trimmed : null;
}

function failure(message = "儲存失敗，請稍後再試。"): MeetingActionState {
  return { status: "error", message };
}

function success(message: string): MeetingActionState {
  return { status: "success", message };
}

function revalidateMeetingPaths() {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/meetings");
}

export async function createMeeting(_previousState: MeetingActionState = initialState, formData: FormData): Promise<MeetingActionState> {
  void _previousState;
  const context = await requireActiveUser("/dashboard/meetings");
  const dateTime = text(formData, "meeting_at", 32);
  const meetingAt = dateTime ? parseTaipeiDateTimeLocal(dateTime) : null;
  if (!meetingAt) return failure("請選擇 Meeting 日期與時間。");
  const past = formData.get("mode") === "past";
  const summary = text(formData,"summary",3000);
  const decisions = text(formData,"decisions",3000);
  const project = text(formData,"study_project",36);
  if (past && meetingAt.getTime() > Date.now()) return failure("補登時間不可晚於現在。");
  if (past && !summary) return failure("請填寫討論摘要。");
  if (!past && meetingAt.getTime() <= Date.now()) return failure("請選擇未來的 Meeting 時間。");

  const supabase = context.supabase;
  const meetingContext = text(formData, "meeting_context", 16) ?? "personal";
  if (meetingContext !== "personal" || context.profile.role !== "student") return failure("只開放學生安排私人討論。");
  const labId=null;
  const studentUserId = context.user.id;
  const { error } = await (supabase as unknown as SupabaseClient).from("meetings").insert({ lab_id: labId, student_user_id: studentUserId, meeting_at: meetingAt.toISOString(), study_project: project || null, summary: summary || null, decisions: past ? decisions || null : null, status: past ? "completed" : "scheduled", created_by: context.user.id });
  if (error) {
    console.error("[meetings] create failed", { operation: "create", code: error.code });
    return failure();
  }
  revalidateMeetingPaths();
  return success(past ? "✓ 已補登至 Meeting 歷史" : "✓ Meeting 已安排");
}

export async function updateMeeting(_previousState: MeetingActionState = initialState, formData: FormData): Promise<MeetingActionState> {
  void _previousState;
  const context = await requireActiveUser("/dashboard/meetings");
  const meetingId = text(formData, "meeting_id", 80);
  const intent = text(formData, "intent", 32);
  const expectedUpdatedAt = text(formData, "expected_updated_at", 80);
  if (!meetingId || !intent || !expectedUpdatedAt) return failure("目前無法修改這筆 Meeting，請重新整理後再試。");
  const supabase = context.supabase as unknown as SupabaseClient;
  const currentResult = await supabase.from("meetings").select("id,lab_id,student_user_id,meeting_at,status,created_by,updated_at").eq("id", meetingId).maybeSingle();
  const meeting = currentResult.data as { id: string; lab_id: string | null; student_user_id: string; meeting_at: string; status: string; created_by: string; updated_at: string } | null;
  if (currentResult.error || !meeting || meeting.updated_at !== expectedUpdatedAt) return failure("這筆 Meeting 已被其他人更新，請重新整理後再試。");
  if(context.profile.role !== "student" || meeting.lab_id) return failure("只能更新自己的私人討論。");
  {
    if (meeting.student_user_id !== context.user.id || meeting.created_by !== context.user.id) return failure("目前無法修改這筆 Meeting，請重新整理後再試。");

  }
  const updates: Record<string, unknown> = {};
  if (["reschedule", "complete", "edit"].includes(intent)) {
    if (intent === "reschedule") {
      if (meeting.status !== "scheduled") return failure("目前無法修改這筆 Meeting，請重新整理後再試。");
      const value = text(formData, "meeting_at", 32);
      const nextAt = value ? parseTaipeiDateTimeLocal(value) : null;
      if (!nextAt) return failure("請選擇 Meeting 日期與時間。");
      if (nextAt.getTime() <= Date.now()) return failure("請選擇未來的 Meeting 時間。");
      updates.meeting_at = nextAt.toISOString();
    } else {
      const summary = text(formData, "summary", 3000);
      const decisions = text(formData, "decisions", 3000);
      const nextValue = text(formData, "next_meeting_at", 32);
      const nextAt = nextValue ? parseTaipeiDateTimeLocal(nextValue) : null;
      if ((intent === "complete" || intent === "edit") && (!isNonEmptyMeetingSummary(summary) || (intent === "complete" && meeting.status !== "scheduled"))) return isNonEmptyMeetingSummary(summary) ? failure("目前無法修改這筆 Meeting，請重新整理後再試。") : failure("請填寫這次 Meeting 的討論摘要。");
      if (nextValue && (!nextAt || nextAt.getTime() <= new Date(meeting.meeting_at).getTime())) return failure("建議下一次 Meeting 必須晚於本次 Meeting。");
      updates.summary = summary || null;
      updates.decisions = decisions || null;
      updates.next_meeting_at = nextAt?.toISOString() ?? null;
      if (intent === "complete") updates.status = "completed";
      if (intent === "edit" && meeting.status !== "completed") return failure("目前無法修改這筆 Meeting，請重新整理後再試。");
    }
  } else if (intent === "cancel") {
    if (meeting.status !== "scheduled") return failure("目前無法修改這筆 Meeting，請重新整理後再試。");
    updates.status = "canceled";
  } else return failure("目前無法修改這筆 Meeting，請重新整理後再試。");

  const updateResult = await supabase.from("meetings").update(updates).eq("id", meetingId).eq("updated_at", expectedUpdatedAt).select("id").maybeSingle();
  if (updateResult.error || !updateResult.data) {
    console.error("[meetings] update failed", { operation: intent, code: updateResult.error?.code });
    return failure(updateResult.error?.code === "PGRST116" ? "這筆 Meeting 已被其他人更新，請重新整理後再試。" : "目前無法修改這筆 Meeting，請重新整理後再試。");
  }
  revalidateMeetingPaths();
  const messages: Record<string, string> = { complete: "✓ Meeting 紀錄已完成", edit: "✓ Meeting 紀錄已更新", reschedule: "✓ Meeting 時間已更新", cancel: "✓ Meeting 已取消" };
  return success(messages[intent] ?? "✓ Meeting 已更新");
}
