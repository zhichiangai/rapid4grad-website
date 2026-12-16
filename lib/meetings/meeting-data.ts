import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { requireActiveUser } from "@/lib/auth/authorization";

import type { MeetingRecord } from "@/lib/meetings/meeting-domain";
import { loadActionsForMeetings } from "@/lib/meeting-actions/action-data";

import { resolveStudentCapabilities } from "@/lib/student/capabilities";

type DbClient = SupabaseClient;

type RawMeeting = Omit<MeetingRecord, "lab_name" | "student_name" | "student_email" | "degree" | "research_area">;

function asDbClient(client: unknown) {
  return client as DbClient;
}

async function enrichMeetings(supabase: DbClient, rows: RawMeeting[]) {
  const studentIds = [...new Set(rows.map((row) => row.student_user_id))];
  const labIds = [...new Set(rows.map((row) => row.lab_id).filter((labId): labId is string => Boolean(labId)))];
  const [profilesResult, labsResult] = await Promise.all([
    studentIds.length ? supabase.from("profiles").select("id,email,full_name,degree,research_area").in("id", studentIds) : Promise.resolve({ data: [] }),
    labIds.length ? supabase.from("labs").select("id,name").in("id", labIds) : Promise.resolve({ data: [] }),
  ]);
  const profiles = new Map((profilesResult.data ?? []).map((profile: { id: string; email: string; full_name: string | null; degree: string | null; research_area: string | null }) => [profile.id, profile]));
  const labs = new Map((labsResult.data ?? []).map((lab: { id: string; name: string }) => [lab.id, lab.name]));
  return rows.map((row) => {
    const profile = profiles.get(row.student_user_id);
    return {
      ...row,
      lab_name: row.lab_id ? labs.get(row.lab_id) : undefined,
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
  const capabilities = await resolveStudentCapabilities(supabase, context.user.id);
  const activeLab = capabilities.lab.labId
    ? { lab_id: capabilities.lab.labId, labs: { id: capabilities.lab.labId, name: capabilities.lab.labName ?? "研究 Lab", status: "active" } }
    : null;
  const { data, error } = await supabase.from("meetings").select("id,lab_id,student_user_id,meeting_at,status,summary,decisions,next_meeting_at,created_by,created_at,updated_at").eq("student_user_id", context.user.id).is("lab_id",null).order("meeting_at", { ascending: false }).returns<RawMeeting[]>();
  if (error) console.error("[meetings] student read failed", { code: error.code });
  const meetings = await enrichMeetings(supabase, data ?? []);
  const actions = await loadActionsForMeetings(supabase, meetings);
  return { context, meetings, actions, activeLab, mode: capabilities.lab.mode };
}
