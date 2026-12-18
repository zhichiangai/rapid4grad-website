import { AdvisorMemorySettings } from "@/components/workspace/AdvisorMemorySettings";
import { requireStudentWorkspace } from "@/lib/auth/authorization";

export default async function AdvisorProfilePage() {
  const context = await requireStudentWorkspace("/dashboard/advisor-profile");
  if (context.profile.role !== "student") return null;
  const { data, error } = await context.supabase.from("advisor_memories")
    .select("id,preference_style,common_questions").eq("user_id", context.user.id)
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error) return <p role="alert" className="p-6">暫時無法讀取指導偏好。<a className="underline" href="/dashboard/advisor-profile">重新載入</a></p>;
  return <AdvisorMemorySettings userId={context.user.id} memory={data} />;
}
