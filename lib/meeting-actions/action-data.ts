import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { MeetingActionRecord } from "@/lib/meeting-actions/action-domain";

const ACTION_FIELDS = "id,meeting_id,lab_id,student_user_id,title,owner_type,owner_user_id,due_date,status,completed_at,created_at,updated_at";

type DbClient = SupabaseClient;

export function loadPersonalMeetingActions(supabase:DbClient,userId:string) {
  return supabase.from("meeting_actions").select(ACTION_FIELDS)
    .eq("student_user_id",userId).is("lab_id",null)
    .order("due_date",{ascending:true,nullsFirst:false}).returns<MeetingActionRecord[]>();
}
export async function loadStudentActions(supabase: DbClient, studentUserId: string) {
  const { data, error } = await supabase.from("meeting_actions").select(ACTION_FIELDS).is("lab_id", null).eq("student_user_id", studentUserId).order("updated_at", { ascending: false }).returns<MeetingActionRecord[]>();
  if (error) {
    console.error("[meeting-actions] read failed", { operation: "student-list", code: error.code });
    return [] as MeetingActionRecord[];
  }
  const meetingIds = [...new Set((data ?? []).map((action) => action.meeting_id))];
  const meetingsResult = await (meetingIds.length ? supabase.from("meetings").select("id,meeting_at").in("id", meetingIds) : Promise.resolve({ data: [] }));
  const meetings = new Map((meetingsResult.data ?? []).map((meeting: { id: string; meeting_at: string }) => [meeting.id, meeting.meeting_at]));
  return (data ?? []).map((action) => ({ ...action, meeting_at: meetings.get(action.meeting_id), lab_name: undefined }));
}
