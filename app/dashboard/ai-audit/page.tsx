import Link from "next/link";
import { redirect } from "next/navigation";
import { AuditStreamingPanel } from "@/components/ai-audit/AuditStreamingPanel";

import { DocumentUploadForm } from "@/components/ai-audit/DocumentUploadForm";
import { getPersonalEligibility } from "@/lib/ai/personal";
import { createV2Client } from "@/lib/supabase/server";

type AuditDocument = {
  id: string;
  original_filename: string;
  document_type: string;
  created_at: string;
};

export default async function AiAuditPage() {
  const supabase = await createV2Client();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?next=/dashboard/ai-audit");
  }

  const [profileResult, eligibility, documentsResult] =
    await Promise.all([
      supabase.from("profiles").select("role").eq("id", user.id).eq("role", "student").maybeSingle(),
      getPersonalEligibility(supabase),
      supabase
        .from("student_documents")
        .select("id,original_filename,document_type,created_at")
        .eq("user_id", user.id)
        .eq("storage_bucket", "student-documents")
        .eq("mime_type", "application/pdf")
        .eq("upload_status", "ready")
        .order("created_at", { ascending: false })
        .limit(20)
        .returns<AuditDocument[]>(),
    ]);
  const documents=documentsResult.data ?? [];
  const canUseAudit=profileResult.data?.role==="student" && eligibility.allowed;
  const {reason,balance}=eligibility;
  return <main className="min-h-screen bg-slate-950 px-4 py-10 text-white">
    <section className="mx-auto max-w-5xl space-y-6">
      <Link href="/dashboard" className="text-cyan-300">← 我的工作台</Link>
      <div className="flex flex-wrap justify-between gap-4">
        <h1 className="text-3xl font-semibold">AI 防電審查</h1>
        <Link href="/dashboard/ai-audit/history">審查歷史 →</Link>
      </div>
      <p>個人剩餘額度 {balance?.remaining ?? "尚未開通"} · 僅在成功儲存結果後扣點</p>
      <p className="text-sm text-slate-300">請先移除敏感資料。送出審查時，文件或草稿會傳送給所選的 AI 服務。</p>
      <DocumentUploadForm canUpload={canUseAudit} reason={reason} remainingPdfAudits={balance?.remaining ?? 0}/>
      {canUseAudit && <AuditStreamingPanel canAudit documents={documents}/>}
    </section>
  </main>;
}
