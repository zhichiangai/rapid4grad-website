"use client";

import { useState, type FormEvent } from "react";

export default function InternalLogin() {
  const [status, setStatus] = useState("idle");
  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === "pending") return;
    setStatus("pending");
    try {
      const res = await fetch("/auth/email-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(event.currentTarget))),
      });
      if (res.ok && (await res.json()).success) {
        window.location.assign("/dashboard");
        return;
      }
    } catch { /* Same generic error for all failures. */ }
    setStatus("failed");
  }
  return (
    <main className="grid min-h-screen place-items-center bg-slate-950 text-white">
      <form onSubmit={login} className="grid w-full max-w-sm gap-5 p-6">
        <h1 className="text-2xl font-semibold">內部測試登入</h1>
        <label>測試帳號<input className="block w-full rounded-xl bg-slate-800 p-3" type="email" name="email" autoComplete="username" required /></label>
        <label>密碼<input className="block w-full rounded-xl bg-slate-800 p-3" type="password" name="password" autoComplete="current-password" required /></label>
        {status === "failed" && <p role="alert">無法登入，請確認測試資格與登入資訊。</p>}
        <button className="rounded-xl bg-cyan-300 p-3 text-slate-950" disabled={status === "pending"}>{status === "pending" ? "驗證中…" : "登入測試帳號"}</button>
        <a className="text-cyan-200" href="/login">返回學生登入</a>
      </form>
    </main>
  );
}
