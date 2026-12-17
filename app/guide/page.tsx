import Link from "next/link";
export const metadata = {
  title: "研究指南",
  description: "RAPID 研究指南與免費教材",
};
export default function Guide() {
  return (
    <main className="min-h-screen bg-slate-950 text-white">
      <section className="mx-auto max-w-3xl px-6 py-10">
        <Link className="text-cyan-200" href="/">
          ← RAPID
        </Link>
        <h1 className="mb-5 mt-20 text-4xl font-semibold">研究指南</h1>
        <p className="text-slate-400">文章區籌備中。</p>
        <Link
          className="mt-12 flex justify-between border-y border-white/10 py-6"
          href="/guide/resources"
        >
          現有免費教材 <span>前往閱讀 →</span>
        </Link>
        <Link className="mt-8 block text-cyan-200" href="/ai-command">
          使用 AI 工具箱 →
        </Link>
      </section>
    </main>
  );
}
