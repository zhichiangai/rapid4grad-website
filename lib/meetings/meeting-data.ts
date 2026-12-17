import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { requireActiveUser } from "@/lib/auth/authorization";

import type { MeetingRecord } from "@/lib/meetings/meeting-domain";
import { loadActionsForMeetings } from "@/lib/meeting-actions/action-data";



type DbClient = SupabaseClient;

type RawMeeting = Omit<MeetingRecord, "lab_name" | "student_name" | "student_email" | "degree" | "research_area">;

function asDbClient(client: unknown) {
  return client as DbClient;
}

async function enrichMeetings(supabase: DbClient, rows: RawMeeting[]) {
  const studentIds = [...new Set(rows.map((row) => row.student_user_id))];
  const profilesResult = await (studentIds.length ? supabase.from("profiles").select("id,email,full_name,degree,research_area").in("id", studentIds) : Promise.resolve({ data: [] }));
  const profiles = new Map((profilesResult.data ?? []).map((profile: { id: string; email: string; full_name: string | null; degree: string | null; research_area: string | null }) => [profile.id, profile]));
  return rows.map((row) => {
    const profile = profiles.get(row.student_user_id);
    return {
      ...row,
      lab_name: undefined,
      student_name: profile?.full_name ?? profile?.email,
      student_email: profile?.email,
      degree: profile?.degree,
      research_area: profile?.research_area,
    } satisfies MeetingRecord;
  });
}

export async function loadStudentMeetings() {
  const context = await requireActiveUser("/dashboard/meetings");
  const supabase = asDbClient(context.supabase);
  const { data, error } = await supabase.from("meetings").select("id,lab_id,student_user_id,meeting_at,status,summary,decisions,next_meeting_at,created_by,created_at,updated_at").eq("student_user_id", context.user.id).is("lab_id",null).order("meeting_at", { ascending: false }).returns<RawMeeting[]>();
  if (error) console.error("[meetings] student read failed", { code: error.code });
  const meetings = await enrichMeetings(supabase, data ?? []);
  const actions = await loadActionsForMeetings(supabase, meetings);
  return { context, meetings, actions };
}
