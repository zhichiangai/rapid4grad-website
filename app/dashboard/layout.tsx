import { headers } from "next/headers";
import type { Workspace } from "@/components/workspace/ResearchDesk";
import { Suspense } from "react";
import { StudentWorkspaceNavigation } from "@/components/workspace/StudentWorkspaceNavigation";
import { StudentWorkspaceCapabilitiesProvider } from "@/components/workspace/StudentWorkspaceCapabilitiesContext";
import { requireStudentWorkspace } from "@/lib/auth/authorization";
import { resolveStudentCapabilities } from "@/lib/student/capabilities";

export default async function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const context = await requireStudentWorkspace("/dashboard");
  const directDesk = context.profile.role==="student" && (await headers()).get("x-rapid-desk-entry")==="1";
  // Seed only full document loads, never reuse an RSC prefetch as private data.
  const [capabilities, snapshot] = await Promise.all([
    resolveStudentCapabilities(context.supabase, context.user.id),
    directDesk ? context.supabase.rpc("study_workspace",{op:"read",item:{}}) : null,
  ]);
  const initialDesk = snapshot && !snapshot.error && snapshot.data
    ? snapshot.data as unknown as Workspace : null;

  return (
    <StudentWorkspaceCapabilitiesProvider key={context.user.id} initialDesk={initialDesk} value={{ isAdmin:context.profile.role==="admin", canUsePdfAudit: capabilities.canUsePdfAudit }}>
      <div className="min-h-screen bg-slate-950 text-white">
        <Suspense fallback={null}><StudentWorkspaceNavigation isAdmin={context.profile.role==="admin"} capabilities={capabilities} /></Suspense>
        {children}
      </div>
    </StudentWorkspaceCapabilitiesProvider>
  );
}
