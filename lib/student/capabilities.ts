import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
export type StudentLabMode = "functional" | "read_only" | "none";

export type StudentCapabilities = {
  identity: { isStudent: boolean };
  personal: {
    weekly: boolean;
    meetings: boolean;
    actions: boolean;
    thesis: boolean;
    graduationRisk: boolean;
    advisorProfile: boolean;
    aiNavigator: boolean;
  };
  course: {
    canOpenLearningCenter: boolean;
  };
  lab: {
    hasActiveLab: boolean;
    labId: string | null;
    labName: string | null;
    mode: StudentLabMode;
    canShareWeekly: boolean;
    canCreateLabMeeting: boolean;
    canManageLabActions: boolean;
    canUsePdfAudit: boolean;
  };
};

export async function resolveStudentCapabilities(
  supabase: SupabaseClient,
  _userId: string,
): Promise<StudentCapabilities> {
  void _userId;
  const {data: personalBalance} = await supabase.rpc("personal_audit_balance");
  return {
    identity: { isStudent: true },
    personal: {
      weekly: true,
      meetings: true,
      actions: true,
      thesis: true,
      graduationRisk: true,
      advisorProfile: true,
      aiNavigator: true,
    },
    course: {
      canOpenLearningCenter: true,
    },
    lab: {
      hasActiveLab: false,
      labId: null,
      labName: null,
      mode:"none",
      canShareWeekly: false,
      canCreateLabMeeting: false,
      canManageLabActions: false,
      canUsePdfAudit: typeof personalBalance === "number",
    },
  };
}
