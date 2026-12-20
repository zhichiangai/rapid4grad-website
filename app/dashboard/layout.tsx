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
  const capabilities = await resolveStudentCapabilities(context.supabase, context.user.id);

  return (
    <StudentWorkspaceCapabilitiesProvider key={context.user.id} value={{ isAdmin:context.profile.role==="admin", canUsePdfAudit: capabilities.canUsePdfAudit }}>
      <div className="min-h-screen bg-slate-950 text-white">
        <Suspense fallback={null}><StudentWorkspaceNavigation isAdmin={context.profile.role==="admin"} capabilities={capabilities} /></Suspense>
        {children}
      </div>
    </StudentWorkspaceCapabilitiesProvider>
  );
}
