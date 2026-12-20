import { cache } from "react";
import "server-only";

import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { createV2Client } from "@/lib/supabase/server";

export type WorkspaceRole = "student" | "professor" | "admin";
export type AccountStatus = "active" | "suspended";

export interface ActiveUserProfile {
  id: string;
  email: string | null;
  full_name: string | null;
  role: WorkspaceRole;
  account_status: AccountStatus;
}

export interface ActiveUserContext {
  user: { id: string; email?: string; app_metadata?: {provider?:string} };
  profile: ActiveUserProfile;
  supabase: Awaited<ReturnType<typeof createV2Client>>;
}

function isWorkspaceRole(value: unknown): value is WorkspaceRole {
  return value === "student" || value === "professor" || value === "admin";
}

function isAccountStatus(value: unknown): value is AccountStatus {
  return value === "active" || value === "suspended";
}

const readIdentity = cache(async () => {
  const supabase = await createV2Client();
  const { data: { user }, error: userError } = await supabase.auth.getUser();

  if (userError || !user) return null;

  const { data: rawProfile, error: profileError } = await supabase
    .from("profiles")
    .select("id,email,full_name,role,account_status")
    .eq("id", user.id)
    .maybeSingle();

  return {user,supabase,rawProfile,profileError};
});
export async function requireActiveUser(nextPath = "/dashboard"): Promise<ActiveUserContext> {
  const identity = await readIdentity();
  if(!identity) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  const {user,supabase,rawProfile,profileError}=identity;
  if (profileError || !rawProfile || !isWorkspaceRole(rawProfile.role) || !isAccountStatus(rawProfile.account_status)) {
    console.error("[auth] Unable to load a valid user profile", {
      code: profileError?.code ?? "INVALID_PROFILE",
    });
    redirect("/login?error=profile_unavailable");
  }

  const profile: ActiveUserProfile = {
    id: rawProfile.id,
    email: rawProfile.email,
    full_name: rawProfile.full_name,
    role: rawProfile.role,
    account_status: rawProfile.account_status,
  };

  if (profile.account_status !== "active" || profile.role === "professor") {
    redirect("/account-suspended");
  }

  return { user, profile, supabase };
}

export async function requireStudentWorkspace(nextPath = "/dashboard") {
  const context = await requireActiveUser(nextPath);
  return context;
}

export async function getActiveApiUser() {
  const supabase = await createV2Client();
  const { data: { user }, error: userError } = await supabase.auth.getUser();

  if (userError || !user) {
    return {
      response: NextResponse.json(
        { success: false, error: "AUTHENTICATION_REQUIRED" },
        { status: 401 },
      ),
    } as const;
  }

  const { data: rawProfile, error: profileError } = await supabase
    .from("profiles")
    .select("id,email,full_name,role,account_status")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !rawProfile || !isWorkspaceRole(rawProfile.role) || !isAccountStatus(rawProfile.account_status)) {
    console.error("[auth] API profile lookup failed", {
      code: profileError?.code ?? "INVALID_PROFILE",
    });
    return {
      response: NextResponse.json(
        { success: false, error: "PROFILE_UNAVAILABLE" },
        { status: 403 },
      ),
    } as const;
  }

  if (rawProfile.account_status !== "active" || rawProfile.role === "professor") {
    return {
      response: NextResponse.json(
        { success: false, error: "ACCOUNT_SUSPENDED" },
        { status: 403 },
      ),
    } as const;
  }

  return {
    context: {
      user,
      profile: {
        id: rawProfile.id,
        email: rawProfile.email,
        full_name: rawProfile.full_name,
        role: rawProfile.role,
        account_status: rawProfile.account_status,
      },
      supabase,
    } satisfies ActiveUserContext,
  } as const;
}
