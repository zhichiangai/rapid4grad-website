import { EntryTiming } from "@/components/workspace/EntryTiming";
import { createV2Client } from "@/lib/supabase/server";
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
  // Both RPCs use only the current session (auth.uid). Never expose either
  // result until the server guard has independently verified the active role.
  const directDesk=(await headers()).get("x-rapid-desk-entry")==="1";
  const started=performance.now();
  const server:Record<string,number>={};
  const timed=async <T,>(name:string,work:PromiseLike<T>)=>{
    const data=await work;
    server[name]=performance.now()-started;
    return data;
  };
  const [context, capabilities, snapshot] = await Promise.all([
    timed("identity",requireStudentWorkspace("/dashboard")),
    timed("balance",createV2Client().then(resolveStudentCapabilities)),
    directDesk ? timed("desk",createV2Client().then(client=>client.rpc("study_workspace",{op:"read",item:{}}))) : null,
  ]);
  const initialDesk = context.profile.role==="student" && snapshot && !snapshot.error && snapshot.data
    ? snapshot.data as unknown as Workspace : null;

  return (
    <StudentWorkspaceCapabilitiesProvider key={context.user.id} initialDesk={initialDesk} value={{ isAdmin:context.profile.role==="admin", canUsePdfAudit: capabilities.canUsePdfAudit }}>
      <div className="min-h-screen bg-slate-950 text-white">
        <Suspense fallback={null}><StudentWorkspaceNavigation isAdmin={context.profile.role==="admin"} capabilities={capabilities} /></Suspense>
        <EntryTiming server={server}/>
        {children}
      </div>
    </StudentWorkspaceCapabilitiesProvider>
  );
}
