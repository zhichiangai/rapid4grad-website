import { CourseCheckoutButton } from "@/components/course/CourseCheckoutButton";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
async function change(form: FormData) {
  "use server";
  const db = await createClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) redirect("/login?next=/course");
  const table = db.from("course_waitlist");
  const { error } =
    form.get("action") === "leave"
      ? await table.delete().eq("student", user.id)
      : await table.upsert({ student: user.id }, { ignoreDuplicates: true });
  redirect(error ? "/course?failed=1" : "/course");
}
export default async function Course({
  searchParams,
}: {
  searchParams: Promise<{ failed?: string }>;
}) {
  const db = await createClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  const joined =
    user &&
    (
      await db
        .from("course_waitlist")
        .select("student")
        .eq("student", user.id)
        .maybeSingle()
    ).data;
  return (
    <main className="min-h-screen bg-[radial-gradient(ellipse_at_top_right,#164055,#020617_60%)] text-white">
      <section className="mx-auto max-w-4xl px-5 py-10">
        <nav className="flex justify-between">
          <Link href="/">← RAPID 研所直達車</Link>
          <Link href="/dashboard/course">我的課程 →</Link>
        </nav>
        <p className="mt-20 text-cyan-300">之強學長　/　V2 即將推出</p>
        <h1 className="my-6 text-4xl font-bold leading-tight md:text-6xl">
          從讀懂文獻，到答得出
          <br />
          教授的下一個問題。
        </h1>
        <p className="max-w-lg leading-8 text-slate-300">
          用自己的論文題目練習。預計一次買斷，保障至少 5 年觀看，購課可同時管理
          10 個進行中的研究專案。
        </p>
        <div className="my-10 grid gap-4 sm:grid-cols-3">
          {[
            "文獻拆解｜從論文限制找出可驗證的研究缺口",
            "Meeting 防電｜用一張圖回答假設、對照與限制",
            "嚴謹使用 AI｜逐句查核來源，避免誤引與誇大",
          ].map((t) => (
            <div
              key={t}
              className="rounded-xl border border-white/10 bg-white/5 p-5 leading-7"
            >
              <h2 className="mb-2 font-bold text-cyan-200">
                {t.split("｜")[0]}
              </h2>
              {t.split("｜")[1]}
            </div>
          ))}
        </div>
        {user &&
          process.env.NODE_ENV === "development" &&
          process.env.RAPID_ENV === "local" &&
          process.env.COURSE_CHECKOUT_MODE === "sandbox" &&
          process.env.ECPAY_ENVIRONMENT === "stage" && (
            <aside className="mb-6 rounded-xl border border-amber-300 p-4">
              僅供本機開發 · 綠界測試環境
              <CourseCheckoutButton />
            </aside>
          )}
        <form action={change}>
          <p className="mb-4">
            {joined
              ? "已加入候補名單"
              : "候補僅供開課通知，使用會員 Email，不會扣款。"}
          </p>
          <button
            name="action"
            value={joined ? "leave" : "join"}
            className="rounded-xl bg-cyan-300 px-5 py-3 font-bold text-slate-950"
          >
            {joined ? "取消候補" : user ? "加入候補名單" : "登入後加入候補"}
          </button>
        </form>
        {(await searchParams).failed && (
          <p role="alert">候補更新失敗，請稍後重試。</p>
        )}
      </section>
    </main>
  );
}
