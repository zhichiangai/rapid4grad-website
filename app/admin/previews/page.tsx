import ResearchDesk from "@/components/workspace/ResearchDesk";
import { requireAdminContext } from "@/lib/admin/authorization";
import { StudentWorkspaceNavigation } from "@/components/workspace/StudentWorkspaceNavigation";
import { Suspense } from "react";
export default async function Preview() {
  await requireAdminContext("/admin/previews");
  return (
    <section>
      <h1 className="text-3xl font-semibold">學生介面預覽</h1>
      <p className="my-5 text-slate-400">
        唯讀導覽示意，使用範例內容。未切換會員身分。
      </p>
      <div inert><Suspense>
        <StudentWorkspaceNavigation previewMode activeHref="/dashboard" />
        <ResearchDesk view="home" preview />
      </Suspense></div>
    </section>
  );
}
