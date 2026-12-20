import { StudentWorkspaceNavigation } from "@/components/workspace/StudentWorkspaceNavigation";
import Link from "next/link";
import { Suspense } from "react";
import { requireActiveUser } from "@/lib/auth/authorization";

export default async function AccountSecurityPage() {
  const context = await requireActiveUser("/account/security");

  return (
    <>
    <Suspense fallback={null}><StudentWorkspaceNavigation isAdmin={"admin" === context.profile.role} /></Suspense>
    <main className="min-h-screen bg-slate-950 px-4 py-10 text-white sm:px-6 lg:px-8">
      <section className="mx-auto w-full max-w-2xl rounded-3xl border border-slate-800 bg-slate-900/80 p-6 shadow-2xl shadow-cyan-950/20 sm:p-8">
        <Link href="/dashboard" className="mb-6 inline-block text-cyan-200">← 回工作台</Link>
        <p className="text-sm font-semibold tracking-[0.28em] text-cyan-300">
          ACCOUNT SECURITY
        </p>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight">
          帳號與安全
        </h1>
        <p className="mt-3 text-sm leading-6 text-slate-400">
          目前登入帳號：{context.user.email ?? "已登入帳號"}
        </p>
        <p className="mt-6 text-sm leading-6 text-slate-300">
          {context.user.app_metadata?.provider==="email" ? "內部測試帳號使用專用入口登入。需要更換密碼時，請聯絡管理員。" : "請使用同一個 Google 帳號登入。要調整登入安全性，請前往 Google 帳戶管理。"}
        </p>
        {context.user.app_metadata?.provider!=="email" && <a className="mt-5 inline-block text-cyan-200" href="https://myaccount.google.com/security" target="_blank" rel="noopener noreferrer">管理 Google 帳戶安全性 ↗</a>}
      </section>
    </main></>
  );
}
