import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { requireActiveUser } from "@/lib/auth/authorization";

import type { MeetingRecord } from "@/lib/meetings/meeting-domain";
import { loadPersonalMeetingActions } from "@/lib/meeting-actions/action-data";



type DbClient = SupabaseClient;

type RawMeeting = Omit<MeetingRecord, "lab_name" | "student_name" | "student_email" | "degree" | "research_area">;

function asDbClient(client: unknown) {
  return client as DbClient;
}

export async function loadStudentMeetings() {
  const context = await requireActiveUser("/dashboard/meetings");
  if(context.profile.role !== "student") return {context,meetings:[],actions:[],failed:false};
  const supabase = asDbClient(context.supabase);
  const [{data,error},tasks]=await Promise.all([
    supabase.from("meetings").select("id,lab_id,student_user_id,meeting_at,status,summary,decisions,next_meeting_at,created_by,created_at,updated_at").eq("student_user_id", context.user.id).is("lab_id",null).order("meeting_at", { ascending: false }).returns<RawMeeting[]>(),
    loadPersonalMeetingActions(supabase,context.user.id),
  ]);
  if (error) console.error("[meetings] student read failed", { code: error.code });
  const meetings = data ?? [];
  const dates=new Map(meetings.map(m=>[m.id,m.meeting_at]));
  if(tasks.error)console.error("[meeting-actions] student read failed",{code:tasks.error.code});
  const actions=(tasks.data??[]).filter(a=>dates.has(a.meeting_id))
    .map(a=>({...a,meeting_at:dates.get(a.meeting_id)}));
  return { context, meetings, actions, failed: Boolean(error), tasksFailed:Boolean(tasks.error) };
}
