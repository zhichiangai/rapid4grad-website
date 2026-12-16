"use client";
import Link from "next/link";
import { useState } from "react";
import { QUIZ_QUESTIONS as questions } from "@/lib/quiz/questions";
import { trackQuiz } from "@/lib/quiz/events";
import { calculateRiskScore } from "@/lib/quiz/scorer";
export function QuizContainer() {
  const [i, step] = useState(0),
    [answers, save] = useState<Record<string, string>>({}),
    [status, set] = useState("");
  const q = questions[i];
  const { plan, reason } = calculateRiskScore(answers);
  const primary =
    "inline-block rounded-full bg-cyan-200 px-6 py-3 text-sm font-semibold text-slate-950 hover:bg-cyan-100 disabled:opacity-50";
  async function send(email: string) {
    set("寄送中…");
    try {
      const post = async (url: string, body: object) => {
        const r = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (!r.ok) throw Error();
        return r.json();
      };
      const { leadId } = await post("/api/leads", { email });
      const result = await post("/api/quiz/submit", { email, leadId, answers });
      if (!result.emailSent) throw Error();
      trackQuiz("email");
      set("已送出，請查看信箱。");
    } catch {
      set("目前無法寄送，仍可在這裡查看清單。");
    }
  }
  return (
    <section className="w-full max-w-xl text-slate-100">
      <Link
        href="/"
        className="text-sm font-semibold tracking-widest text-cyan-200"
      >
        RAPID4GRAD
      </Link>
      <div className="mt-6 rounded-3xl border border-white/10 bg-[#101b2c] p-6 sm:p-9">
        {q ? (
          <>
            <p className="flex justify-between text-sm text-cyan-200">
              研究狀態診斷<span>{i + 1} / 7</span>
            </p>
            <div className="mt-4 h-1 rounded bg-white/10">
              <div
                className="h-full rounded bg-cyan-200"
                style={{ width: ((i + 1) / 7) * 100 + "%" }}
              />
            </div>
            <h1 className="my-7 text-2xl font-semibold">{q.question}</h1>
            <div className="grid gap-3">
              {q.options.map((o) => (
                <button
                  key={q.id + o.value}
                  aria-pressed={answers[q.id] === o.value}
                  onClick={() => save({ ...answers, [q.id]: o.value })}
                  className="rounded-2xl border border-white/10 p-4 text-left hover:bg-white/5 aria-pressed:border-cyan-200 aria-pressed:bg-cyan-200/10"
                >
                  {o.label}
                </button>
              ))}
            </div>
            <div className="mt-7 flex items-center justify-between">
              {i ? (
                <button onClick={() => step(i - 1)}>上一題</button>
              ) : (
                <span className="text-sm text-slate-400">免登入・免填信箱</span>
              )}
              <button
                className={primary}
                disabled={!answers[q.id]}
                onClick={() => {
                  if (!i) trackQuiz("start");
                  if (i === 6) trackQuiz("finish");
                  step(i + 1);
                }}
              >
                {i === 6 ? "查看行動清單" : "下一題"}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm text-cyan-200">今天先做這件事</p>
            <h1 className="my-4 text-3xl font-semibold">{plan.title}</h1>
            <p className="text-slate-300">{reason}</p>
            <ol className="my-7 grid list-decimal gap-4 pl-5 marker:text-cyan-200">
              {plan.steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
            <Link
              className={primary}
              onClick={() => trackQuiz("tool")}
              href={"/dashboard/ai-command?tool=" + plan.tool}
            >
              用 AI 指令接著做 →
            </Link>
            <p className="mt-3 text-sm text-slate-400">
              工具需免費登入。也可以直接照清單開始。
            </p>
            <details className="my-6 border-y border-white/10 py-5">
              <summary className="cursor-pointer">
                寄一份清單給我（選填）
              </summary>
              <p className="my-3 text-sm text-slate-400">
                送出後會保存信箱及作答紀錄，寄送本次清單，不訂閱行銷信。
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  send(String(new FormData(e.currentTarget).get("email")));
                }}
                className="flex gap-2"
              >
                <input
                  type="email"
                  required
                  name="email"
                  aria-label="Email"
                  placeholder="Email"
                  className="min-w-0 flex-1 rounded-xl bg-slate-950 px-3"
                />
                <button
                  disabled={status === "寄送中…" || status.startsWith("已")}
                  className={primary}
                >
                  寄送
                </button>
              </form>
              <p role="status">{status}</p>
            </details>
            <div className="flex justify-between text-sm text-slate-300">
              <button
                onClick={() => {
                  save({});
                  step(0);
                  set("");
                }}
              >
                重新診斷
              </button>
              <Link href="/course">了解 V2 課程候補 →</Link>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
