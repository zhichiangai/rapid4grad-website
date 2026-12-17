import Link from "next/link";
export function HomepagePositioning({admin=false,signedIn=false}:{admin?:boolean;signedIn?:boolean}) {
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <nav className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-5 py-6 text-sm">
        <strong className="text-lg tracking-tight">
          RAPID<span className="text-cyan-300">4GRAD</span>
        </strong>
        <div className="flex flex-wrap gap-4">{admin&&<Link className="text-cyan-200" href="/admin">營運控制台</Link>}<Link href={signedIn?"/dashboard":"/login"}>{signedIn?"我的研究":"登入研究工作台 ↗"}</Link></div>
      </nav>
      <section className="bg-[radial-gradient(ellipse_at_center,#103048,transparent_68%)] px-5 py-16 text-center sm:py-24">
        <p className="text-sm tracking-widest text-cyan-200">
          之強學長　／　研所直達車
        </p>
        <h1 className="my-6 text-[clamp(1.95rem,6vw,3.75rem)] font-semibold leading-tight tracking-tight">
          研究卡住了，<span className="block sm:inline">該從哪裡開始？</span>
        </h1>
        <p className="text-slate-300">
          從選題、讀文獻到論文口試，<span className="block sm:inline">找出今天能做的一件事。</span>
        </p>
        <div className="mt-9 flex flex-wrap items-center justify-center gap-6">
          <Link
            className="rounded-full bg-cyan-200 px-6 py-3 font-semibold text-slate-950"
            href="/quiz"
          >
            免費做研究狀態診斷
          </Link>
          <Link href="/ai-command">直接使用 AI 工具箱 →</Link>
        </div>
        <p className="mt-5 text-sm text-slate-400">
          7 題 · 免註冊 · 立即查看個人行動清單
        </p>
      </section>
      <section className="mx-auto max-w-4xl px-5 pb-12">
        <h2 className="mb-6 text-sm text-slate-400">今天想完成什麼？</h2>
        <div className="grid gap-5 sm:grid-cols-3">
          {["Meeting 防電演練", "找出文獻缺口", "核對 AI 證據鏈"].map(
            (x, i) => (
              <Link
                className="border-t border-white/15 py-5 text-lg hover:text-cyan-200"
                key={x}
                href={"/dashboard/ai-command?tool=" + [0, 1, 3][i]}
              >
                {x} ↗
              </Link>
            ),
          )}
        </div>
        <footer className="mt-12 flex flex-wrap justify-between gap-4 text-sm text-slate-400">
          <Link href="/guide">研究指南</Link>
          <Link href="/course">V2 線上課程 · 加入候補 →</Link>
        </footer>
      </section>
    </main>
  );
}
