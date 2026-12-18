import Link from "next/link";

export default function StudentGuide() {
  return <main className="mx-auto max-w-3xl px-6 py-8">
    <Link href="/dashboard" className="text-sm text-cyan-200">← 回工作台</Link>
    <h1 className="mt-10 text-3xl font-bold">研究指南</h1>
    <p className="mt-4 text-slate-300">新文章籌備中。先從免費教材練習找出研究缺口，再用 AI 工具箱整理下一次討論的問題。</p>
    <Link href="/dashboard/guide/resources" className="my-8 flex justify-between border-y border-white/10 py-6 text-cyan-200">閱讀免費教材 <span>→</span></Link>
    <Link href="/dashboard/ai-command" className="text-cyan-200">開啟 AI 工具箱 →</Link>
  </main>;
}
