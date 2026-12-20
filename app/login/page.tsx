import { isSafeNextPath } from "@/lib/workspace/access";
import { EmbeddedAlert } from "@/components/home/EmbeddedAlert";

export default async function Login({ searchParams }: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { next, error } = await searchParams;
  const destination = typeof next === "string" && isSafeNextPath(next)
    ? "/auth/login?next=" + encodeURIComponent(next) : "/auth/login";
  return (
    <main className="grid min-h-screen place-items-center bg-slate-950 px-5 text-white">
      <section className="w-full max-w-md rounded-3xl border border-slate-800 bg-slate-900 p-8">
        <p className="text-sm font-bold tracking-widest text-cyan-300">RAPID4GRAD</p>
        <h1 className="mt-5 text-3xl font-semibold">登入研究工作台</h1>
        <p className="my-5 leading-7 text-slate-300">首次登入會自動建立學生帳號。已有課程或研究紀錄？請選用原本的 Google 帳號。</p>
        <EmbeddedAlert />
        {error && <p role="alert" className="my-4 text-amber-200">登入沒有完成，請重新選擇 Google 帳號。</p>}
        <a className="block rounded-xl bg-white p-4 text-center font-semibold text-slate-950 hover:bg-cyan-100" href={destination}>使用 Google 登入</a>
      </section>
    </main>
  );
}
