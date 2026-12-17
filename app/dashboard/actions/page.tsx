import { redirect } from "next/navigation";
import { StudentActionCenter } from "@/components/meeting-actions/StudentActionCenter";
import { loadStudentActions } from "@/lib/meeting-actions/action-data";
import { requireStudentWorkspace } from "@/lib/auth/authorization";


export default async function StudentActionsPage() {
  const context = await requireStudentWorkspace("/dashboard/actions");
  if (context.profile.role !== "student") redirect("/dashboard");
  const actions = await loadStudentActions(context.supabase,context.user.id);
  return <StudentActionCenter actions={actions} userId={context.user.id} canWrite />;
}
