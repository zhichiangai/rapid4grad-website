"use client";

import { QuickPrompt } from "@/components/ai-command/QuickPrompt";
import { MeetingTime } from "@/components/meetings/MeetingTime";
import { MeetingIntelligenceLauncher } from "@/components/meetings/MeetingIntelligenceLauncher";
import Link from "next/link";
import {useRouter} from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";

type Project = {
  id: string;
  title: string;
  icon: string;
  color: string;
  goal: string;
  archived: boolean;
};
const kinds = {
  task: "待辦",
  milestone: "里程碑",
  chapter: "論文章節",
  note: "研究筆記",
  reference: "文獻與檔案連結",
  paper: "期刊投稿",
};
type Kind = keyof typeof kinds;
type Revision = {
  at: string;
  state: string;
  journal: string;
  details: string;
  manuscript: string;
  submitted: string;
  due: string;
};
type Entry = Revision & {
  created_at: string;
  id: string;
  project: string;
  kind: Kind;
  title: string;
  url: string;
  history: Revision[];
};
type Preferences = {
  degree: string;
  stage: string;
  field: string;
  target_month: string;
  school: string;
  topic: string;
  meeting_frequency: string;
  needs: string[];
  graduated: boolean;
  reminders: boolean;
};
export type Workspace = {
  limit: number;
  preferences: Preferences | null;
  projects: Project[];
  entries: Entry[];
  meetings: {
    id: string;
    project: string | null;
    meeting_at: string;
    summary: string;
    status: string;
  }[];
  actions: {
    id: string;
    project: string | null;
    title: string;
    due: string;
    state: string;
  }[];
};
const stages = [
  "尋找教授",
  "探索方向",
  "文獻閱讀",
  "研究設計",
  "實驗與分析",
  "論文撰寫",
  "投稿與修改",
  "口試準備",
];
const pain = [
  "找教授",
  "選題困難",
  "找研究缺口",
  "準備 Meeting",
  "管理待辦",
  "研究卡關",
  "寫論文",
  "使用 AI",
  "擔心延畢",
  "回覆審稿",
  "準備口試",
];
const colors = {
  cyan: "text-cyan-300",
  violet: "text-violet-300",
  amber: "text-amber-300",
  green: "text-emerald-300",
};
const phases = [
  "Draft",
  "Submitted",
  "With Editor",
  "Under Review",
  "Minor Revision",
  "Major Revision",
  "Rejected",
  "Accepted",
  "Published",
];
const taskStates = { todo: "待處理", doing: "進行中", done: "完成" };
const card =
  "rounded-3xl border border-white/10 bg-slate-900/80 p-5 sm:p-6 space-y-4";
const button =
  "rounded-xl bg-cyan-300 px-4 py-2 font-semibold text-slate-950 hover:bg-cyan-200 disabled:opacity-40";
const muted =
  "rounded-xl border border-white/15 px-3 py-2 text-sm hover:border-cyan-300";
const field =
  "block mt-1.5 w-full rounded-xl border border-white/15 bg-slate-950 px-3 py-2 text-white focus:border-cyan-400";
const today = (date = new Date()) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei" }).format(date);
const time = (date: string) =>
  new Date(date).toLocaleString("zh-TW", {
    timeZone: "Asia/Taipei",
    dateStyle: "full",
    timeStyle: "short",
  });
function Input({
  name,
  label,
  value,
  type = "text",
  required = false,
  max = 120,
}: {
  name: string;
  label: string;
  value?: string;
  type?: string;
  required?: boolean;
  max?: number;
}) {
  return (
    <label className="block text-sm text-slate-300">
      {label}
      <input
        name={name}
        type={type}
        className={field}
        required={required}
        maxLength={max}
        defaultValue={value ?? ""}
      />
    </label>
  );
}
function Select({
  name,
  label,
  value,
  items,
}: {
  name: string;
  label: string;
  value?: string;
  items: string[];
}) {
  return (
    <label className="block text-sm text-slate-300">
      {label}
      <select required className={field} name={name} defaultValue={value || ""}>
        <option disabled value="">
          請選擇
        </option>
        {items.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    </label>
  );
}
function Profile({
  prefs,
  save,
}: {
  prefs: Preferences | null;
  save: (op: string, item: object) => Promise<boolean>;
}) {
  const [step, setStep] = useState(prefs ? 3 : 1);
  return (
    <form
      className={card}
      onSubmit={(e) => {
        e.preventDefault();
        if (step < 3) {
          setStep(step + 1);
          return;
        }
        const f = new FormData(e.currentTarget);
        void save("preferences", {
          ...Object.fromEntries(f),
          needs: f.getAll("needs"),
          target_month: f.get("target_month")
            ? f.get("target_month") + "-01"
            : null,
        });
      }}
    >
      <p className="text-xs tracking-widest text-cyan-300">
        RESEARCH PROFILE　/　{step} OF 3
      </p>
      <h2 className="text-xl font-semibold">
        {prefs ? "我的研究背景" : "建立你的研究工作台"}
      </h2>
      <div hidden={!prefs && step !== 1}>
        <Select
          name="degree"
          label="目前身分"
          items={[
            "大學專題生",
            "準研究生",
            "碩士生",
            "博士生",
            "在職專班",
            "其他",
          ]}
          value={prefs?.degree}
        />
      </div>
      <fieldset hidden={!prefs && step !== 2}>
        <legend>目前最困擾的事（可複選、可略過）</legend>
        <div className="mt-3 flex flex-wrap gap-2">
          {pain.map((x) => (
            <label
              key={x}
              className={muted + " cursor-pointer has-checked:bg-cyan-900"}
            >
              <input
                type="checkbox"
                className="mr-2 accent-cyan-300"
                name="needs"
                value={x}
                defaultChecked={prefs?.needs.includes(x)}
              />
              {x}
            </label>
          ))}
        </div>
      </fieldset>
      {step === 3 && (
        <>
          <Select
            name="stage"
            label="研究階段"
            items={stages}
            value={prefs?.stage}
          />
          <details>
            <summary className="cursor-pointer text-cyan-200">
              補充研究資料（選填）
            </summary>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <fieldset className="col-span-full">
                <legend className="mb-3 text-sm">
                  研究方式（選填，可複選）
                </legend>
                <div className="flex flex-wrap gap-3">
                  {[
                    "文本與論述",
                    "質性與田野",
                    "量化分析",
                    "實驗研究",
                    "計算與模擬",
                    "設計與創作",
                    "跨領域",
                    "還不確定",
                  ].map((m) => (
                    <label key={m} className="text-sm">
                      <input
                        type="checkbox"
                        name="needs"
                        value={"方法：" + m}
                        defaultChecked={prefs?.needs.includes("方法：" + m)}
                      />{" "}
                      {m}
                    </label>
                  ))}
                </div>
              </fieldset>
              <Input label="研究領域" name="field" value={prefs?.field} />
              <Input label="學校及系所" name="school" value={prefs?.school} />
              <Input label="研究題目" name="topic" value={prefs?.topic} />
              <Input
                label="Meeting 頻率"
                name="meeting_frequency"
                value={prefs?.meeting_frequency}
              />
              <Input
                type="month"
                label="預計畢業年月"
                name="target_month"
                value={prefs?.target_month?.slice(0, 7)}
              />
            </div>
          </details>
        </>
      )}
      <div className="flex gap-3">
        {!prefs && step > 1 && (
          <button
            type="button"
            className={muted}
            onClick={() => setStep(step - 1)}
          >
            上一步
          </button>
        )}
        <button className={button}>
          {step < 3 ? "下一步" : "儲存研究背景"}
        </button>
      </div>
    </form>
  );
}

function ProjectFields({ p }: { p?: Project }) {
  return (
    <>
      <Input name="title" label="專案名稱" required value={p?.title} />
      <details>
        <summary>更多設定</summary>
        <Input name="goal" label="研究目標" value={p?.goal} max={500} />
        <div className="grid grid-cols-2 gap-3">
          <Select
            label="圖示"
            name="icon"
            value={p?.icon ?? "◈"}
            items={["◈", "✦", "◎", "△", "▣", "✎"]}
          />
          <label>
            顏色
            <select
              className={field}
              name="color"
              defaultValue={p?.color ?? "cyan"}
            >
              {["青藍", "紫色", "琥珀", "綠色"].map((c, i) => (
                <option key={c} value={Object.keys(colors)[i]}>
                  {c}
                </option>
              ))}
            </select>
          </label>
        </div>
      </details>
    </>
  );
}

function EntryFields({ kind, e }: { kind: Kind; e?: Entry }) {
  return (
    <>
      <Input
        label={kind === "paper" ? "論文名稱" : "標題"}
        name="title"
        value={e?.title}
        required
        max={240}
      />
      {kind === "paper" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Input name="journal" label="期刊" value={e?.journal} />
          <Input
            name="manuscript"
            label="Manuscript ID"
            value={e?.manuscript}
          />
          <Input
            name="submitted"
            type="date"
            label="投稿日期"
            value={e?.submitted}
          />
          <Select
            name="state"
            label="投稿狀態"
            items={phases}
            value={e?.state ?? "Draft"}
          />
        </div>
      )}
      <label className="block">
        {kind === "paper" ? "審稿意見與修改紀錄" : "內容與備註"}
        <textarea
          name="details"
          rows={4}
          maxLength={12000}
          className={field}
          defaultValue={e?.details}
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input
          type="date"
          name="due"
          label={kind === "paper" ? "修改期限" : "截止日（選填）"}
          value={e?.due}
        />
        <Input
          name="url"
          type="url"
          label={kind === "paper" ? "投稿系統網址" : "參考連結（選填）"}
          value={e?.url}
          max={2048}
        />
      </div>
    </>
  );
}

import {demoChange,exampleWorkspace} from "@/lib/admin/workspace-demo";
import {useStudentWorkspaceCapabilities} from "./StudentWorkspaceCapabilitiesContext";
export default function ResearchDesk({ view, preview=false }: { view: string;preview?:boolean }) {
  const router=useRouter();
  const [slow, setSlow] = useState(false);
  const {demo,setDemo,deskCache,updateProjects}=useStudentWorkspaceCapabilities();
  const [cached]=useState(()=> !preview && (view==="home" || view==="projects") && deskCache?.current &&
    Date.now()-deskCache.current.at < 15000 ? deskCache.current.data : null);
  const [studentData, setData] = useState<Workspace | null>(cached);
  const data=preview?(demo??exampleWorkspace()):studentData;
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState(() =>
    typeof window === "undefined"
      ? ""
      : (new URLSearchParams(window.location.search).get("project") ?? ""),
  );
  const [kind, setKind] = useState<Kind>(view === "papers" ? "paper" : "task");
  const [query, setQuery] = useState("");
  const [board, setBoard] = useState(false);
  const [editing, setEditing] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const save = useCallback(async (op: string, item: object) => {
    if(preview){
      if(!demo||!setDemo)return false;
      try{
        const next=demoChange(demo,op,item);
        setDemo(next);
        setEditing("");
        if(op==="project"&&!("id" in item))setSelected(next.projects.at(-1)?.id??"");
        setMessage("已更新範例，重新整理即可重設");
        return true;
      }catch{
        setMessage("無法更新範例，請確認專案名額及欄位。");
        return false;
      }
    }
    setBusy(true);
    setMessage("");
    try {
      const started = performance.now();
      const { data: result, error } = await createClient().rpc(
        "study_workspace",
        { op, item },
      );
      if (error) throw error;
      const next = result as Workspace;
      if (op === "read") {
        performance.measure("rapid.workspace.read", { start: started });
      }
      if(deskCache) deskCache.current={data:next,at:Date.now()};
      updateProjects?.({projects:next.projects,at:Date.now()});
      setData(next);
      if(op==="meeting" || op==="project")router.refresh();
      if (op !== "read") {
        setMessage("已儲存");
        setEditing("");
      }
      if (op === "project" && !("id" in item))
        setSelected(next.projects.at(-1)?.id ?? "");
      return true;
    } catch (error) {
      const msg = (error as { message?: string }).message ?? "";
      setMessage(
        msg.includes("project_limit")
          ? "已達進行中專案上限，請先封存其他專案。"
          : "無法存取研究資料，請確認連線、欄位及權限後重試。",
      );
      return false;
    } finally {
      setBusy(false);
    }
  }, [preview,demo,setDemo,router,deskCache,updateProjects]);
  useEffect(() => {
    if (preview || cached) return;
    const timer = setTimeout(() => setSlow(true), 1500);
    void save("read", {}).finally(() => clearTimeout(timer));
    return () => clearTimeout(timer);
  }, [preview,save,cached]);
  useEffect(() => {
    if (!studentData || preview) return;
    const frame = requestAnimationFrame(() => {
      performance.measure("rapid.workspace.visible", { start: 0 });
      try {
        const raw = sessionStorage.getItem("rapid.login.time");
        if (!raw) return;
        sessionStorage.removeItem("rapid.login.time");
        const [start, auth] = JSON.parse(raw);
        const end = Date.now();
        if (start <= auth && auth <= end && end-start < 60000) {
          setMessage(`登入耗時 ${auth-start} ms · 工作台 ${end-auth} ms · 合計 ${end-start} ms`);
        }
      } catch { /* Timing is optional. */ }
    });
    return () => cancelAnimationFrame(frame);
  }, [studentData, preview]);
  const form =
    (op: string, extra: object = {}) =>
    async (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const f = e.currentTarget;
      const values = Object.fromEntries(new FormData(f));
      if (values.meeting_at) values.meeting_at += ":00+08:00";
      if (await save(op, { ...values, ...extra })) f.reset();
    };
  const notice = (
    <p role="status" className="text-sm text-cyan-200">
      {busy ? "同步中…" : message}
    </p>
  );
  if (!data)
    return (
      <div className="mx-auto max-w-3xl px-5 py-12">
        {notice}
        {busy && <div role="status">
          <p className="mb-5 text-sm text-slate-300">{slow ? "仍在讀取研究資料，你可以先使用上方工具。" : "正在整理你的研究工作台…"}</p>
          <div aria-hidden className="h-32 rounded-2xl bg-white/5 motion-safe:animate-pulse" />
        </div>}
        {!busy && message && (
          <button className={muted} onClick={() => save("read", {})}>
            重新載入
          </button>
        )}
      </div>
    );
  const prefs = data.preferences;
  const active = data.projects.filter((p) => !p.archived);
  const project =
    data.projects.find(
      (p) => p.id === selected && p.archived === showArchived,
    ) ?? data.projects.find((p) => p.archived === showArchived);
  const visible = (id: string | null) => !id || active.some((p) => p.id === id);
  const upcoming = data.meetings
    .filter(
      (m) =>
        visible(m.project) &&
        m.status === "scheduled" &&
        new Date(m.meeting_at).getTime() > Date.now(),
    )
    .reverse();
  const tasks = [
    ...data.entries.filter(
      (e) =>
        !["note", "reference", "paper"].includes(e.kind) && e.state !== "done",
    ),
    ...data.actions,
  ]
    .filter((t) => visible(t.project))
    .sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"));
  const filtered = data.entries.filter(
    (e) =>
      (view === "papers"
        ? e.kind === "paper" && visible(e.project)
        : e.project === project?.id) &&
      [e.title, e.details, e.journal, e.manuscript]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const title =
    view === "settings"
      ? "個人設定"
      : view === "papers"
        ? "期刊投稿"
        : view === "projects"
          ? "My Project"
          : "今天想完成什麼？";
  const deadline = (due: string) =>
    due && (
      <span className={due < today() ? "text-amber-300" : "text-slate-400"}>
        {due < today() ? "已逾期 · " : ""}
        {due}
      </span>
    );
  const projectLink = (id: string | null) =>
    "/dashboard?view=projects" +
    (id ? "&project=" + encodeURIComponent(id) : "");
  const renderEntry = (e: Entry) => {
    const locked = data.projects.find((p) => p.id === e.project)?.archived;
    return (
      <article key={e.id} className={card + " min-w-0 break-words"}>
        <p className="text-sm text-cyan-300">
          {kinds[e.kind]} ·{" "}
          {data.projects.find((p) => p.id === e.project)?.title}
        </p>
        <h3 className="text-lg font-semibold">{e.title}</h3>
        {e.kind === "paper" && (
          <p>
            {[e.journal, e.manuscript, e.submitted, e.state]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}
        {deadline(e.due)}
        {e.details && (
          <p className="whitespace-pre-wrap text-sm leading-7 text-slate-300">
            {e.details}
          </p>
        )}
        {e.url && /^https?:\/\//.test(e.url) && (
          <a
            className="block text-cyan-300 underline"
            target="_blank"
            rel="noreferrer"
            href={e.url}
          >
            開啟連結 ↗
          </a>
        )}
        {e.history.length > 0 && (
          <details>
            <summary>歷次投稿與修改（{e.history.length}）</summary>
            {e.history
              .slice()
              .reverse()
              .map((h, i) => (
                <p
                  key={i}
                  className="mt-2 whitespace-pre-wrap border-t border-white/10 py-2 text-sm"
                >
                  {[
                    time(h.at),
                    h.journal,
                    h.manuscript,
                    h.state,
                    h.submitted,
                    h.due,
                    h.details,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              ))}
          </details>
        )}
        {!locked && (
          <div className="flex flex-wrap gap-2">
            {e.kind !== "paper" && (
              <select
                aria-label={e.title + "狀態"}
                className={muted + " bg-slate-900"}
                value={e.state}
                onChange={(x) =>
                  save("entry", {
                    id: e.id,
                    project: e.project,
                    state: x.target.value,
                  })
                }
              >
                {Object.entries(taskStates).map(([v, t]) => (
                  <option key={v} value={v}>
                    {t}
                  </option>
                ))}
              </select>
            )}
            <button
              className={muted}
              onClick={() => setEditing(editing === e.id ? "" : e.id)}
            >
              {editing === e.id ? "取消" : "編輯"}
            </button>
            <button
              className={muted}
              onClick={() =>
                confirm("確定刪除這筆紀錄及其歷史？") &&
                save("delete_entry", { id: e.id, project: e.project })
              }
            >
              刪除
            </button>
          </div>
        )}
        {editing === e.id && !locked && (
          <form
            className="space-y-3"
            onSubmit={form("entry", { project: e.project, id: e.id })}
          >
            <EntryFields kind={e.kind} e={e} />
            <button className={button}>儲存變更</button>
          </form>
        )}
      </article>
    );
  };
  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs tracking-[.25em] text-cyan-300">
            RAPID　/　{prefs?.graduated ? "已畢業" : prefs?.stage || "開始設定"}
          </p>
          <h1 className="mt-2 text-3xl font-bold">{title}</h1>
        </div>
        {notice}
      </header>
      <fieldset className="min-w-0 space-y-5" disabled={busy}>
        {view === "settings" && <Profile prefs={prefs} save={save} />}
        {prefs && view === "settings" && (
          <section className={card}>
            <h2 className="text-xl font-semibold">學業狀態與通知</h2>
            <p>
              目前
              {prefs.graduated
                ? "已畢業，停止所有研究提醒。"
                : "在學中。可選擇每天以 Email 收到明天的會議與截止事項。"}
              課程權限不受影響。
            </p>
            <label className="block">
              <input
                type="checkbox"
                disabled={prefs.graduated}
                checked={prefs.reminders}
                onChange={(e) =>
                  save("notifications", {
                    graduated: false,
                    reminders: e.target.checked,
                  })
                }
              />{" "}
              接收研究提醒信
            </label>
            <button
              className={button}
              onClick={() => {
                if (
                  prefs.graduated ||
                  confirm("標記畢業並停止研究提醒？資料和課程都會保留。")
                )
                  void save("notifications", {
                    graduated: !prefs.graduated,
                    reminders: false,
                  });
              }}
            >
              {prefs.graduated ? "恢復在學" : "我畢業了"}
            </button>
            {!preview && <Link className="block text-cyan-300" href="/account/security">帳號安全 →</Link>}
          </section>
        )}
        {view === "home" && (
          <div className="mx-auto max-w-3xl space-y-10">
            <QuickPrompt compact />
            <section className="space-y-4">
              <div className="flex justify-between">
                <h2 className="text-xl font-semibold">下一次 Meeting</h2>
                <Link prefetch={true} className="text-cyan-200" href="/dashboard/meetings">
                  {upcoming.length ? "查看會議" : "安排時間"} →
                </Link>
              </div>
              {upcoming.length > 0 && <div><p>{time(upcoming[0].meeting_at)}</p><p className="break-words text-sm text-cyan-200">{[active.find(p=>p.id===upcoming[0].project)?.title,upcoming[0].summary?.split("\n")[0].slice(0,90)].filter(Boolean).join(" · ")}</p></div>}
              {tasks.slice(0, 3).map((t) => (
                <Link
                  key={t.id}
                  className="block text-slate-300"
                  href={projectLink(t.project)}
                >
                  ○ {t.title} {deadline(t.due)}
                </Link>
              ))}
              <Link
                className="inline-block text-cyan-200"
                href="/dashboard/ai-command?tool=0"
              >
                準備簡報 →
              </Link>
            </section>
            <section className="space-y-4">
              <h2 className="text-xl font-semibold">我的研究</h2>
              {active.map((p) => (
                <Link key={p.id} className="block" href={projectLink(p.id)}>
                  {p.title} →
                </Link>
              ))}
              {!active.length && (
                <Link href={projectLink(null)}>＋ 建立第一個專案</Link>
              )}
            </section>
            {!prefs && (
              <Link
                className="block text-slate-400"
                href="/dashboard?view=settings"
              >
                選填研究背景 →
              </Link>
            )}
          </div>
        )}
        {(view === "projects" || view === "papers") && (
          <>
            <Link className="text-cyan-200" href="/dashboard/meetings">
              所有 Meeting →
            </Link>
            <div className="grid gap-5 lg:grid-cols-[15rem_minmax(0,1fr)]">
              <aside className="space-y-4">
                <div className={card}>
                  <h2 className="font-semibold">
                    進行中 {active.length} / {data.limit}
                  </h2>
                  {view === "projects" && (
                    <label className="block text-sm">
                      <input
                        type="checkbox"
                        checked={showArchived}
                        onChange={(e) => {
                          setShowArchived(e.target.checked);
                          setSelected("");
                          setEditing("");
                        }}
                      />{" "}
                      查看封存
                    </label>
                  )}
                  {data.projects
                    .filter((p) => p.archived === showArchived)
                    .map((p) => (
                      <button
                        key={p.id}
                        onClick={() => {
                          setSelected(p.id);
                          setEditing("");
                        }}
                        className={
                          "block w-full break-words rounded-xl p-2 text-left " +
                          (project?.id === p.id ? "bg-white/10 " : "") +
                          colors[p.color as keyof typeof colors]
                        }
                      >
                        {p.icon} {p.title}
                      </button>
                    ))}
                  {!showArchived && active.length < data.limit && (
                    <details open={!active.length}>
                      <summary className="cursor-pointer text-cyan-200">
                        ＋ 新增專案
                      </summary>
                      <form
                        className="mt-3 space-y-3"
                        onSubmit={form("project")}
                      >
                        <ProjectFields />
                        <button className={button}>建立專案</button>
                      </form>
                    </details>
                  )}
                  {!showArchived && active.length === data.limit && (
                    <p className="text-sm text-slate-400">
                      封存專案即可釋放名額。
                    </p>
                  )}
                </div>
              </aside>
              <section className="min-w-0 space-y-4">
                {project ? (
                  <>
                    <section key={project.id} className={card}>
                      <h2 className="break-words text-2xl font-bold">
                        {project.icon} {project.title}
                      </h2>
                      <p className="break-words text-slate-300">
                        {project.goal}
                      </p>
                      {view === "projects" && (
                        <>
                          <div className="flex flex-wrap gap-2">
                            <button
                              className={muted}
                              disabled={busy}
                              onClick={async () => {
                                const ok=await save("project",{id:project.id,archived:!project.archived});
                                if (ok && project.archived) {
                                  setShowArchived(false); setSelected(project.id); setQuery("");
                                  setMessage("已重新啟用，現在可以繼續編輯專案。");
                                }
                              }}
                            >
                              {project.archived ? "重新啟用" : "封存專案"}
                            </button>
                            {project.archived && (
                              <button
                                className={muted}
                                onClick={() =>
                                  confirm(
                                    "永久刪除專案及其任務、筆記與投稿歷史？會議紀錄將保留。",
                                  ) &&
                                  save("delete_project", { id: project.id })
                                }
                              >
                                刪除專案
                              </button>
                            )}
                          </div>
                          {!project.archived && (
                            <details>
                              <summary>編輯專案</summary>
                              <form
                                className="mt-3 space-y-3"
                                onSubmit={form("project", { id: project.id })}
                              >
                                <ProjectFields p={project} />
                                <button className={button}>更新專案</button>
                              </form>
                            </details>
                          )}
                          <div className="flex flex-wrap gap-2">
                            <button
                              className={muted}
                              onClick={async () => {
                                const bg = [
                                  project.title,
                                  project.goal,
                                  prefs?.topic,
                                  prefs?.field,
                                  prefs?.stage,
                                  ...data.meetings
                                    .filter(
                                      (m) =>
                                        m.project === project.id &&
                                        m.status === "completed",
                                    )
                                    .slice(0, 1)
                                    .map((m) => "上次討論：" + m.summary),
                                  ...tasks
                                    .filter((t) => t.project === project.id)
                                    .map((t) => "待確認：" + t.title),
                                ]
                                  .filter(Boolean)
                                  .join("\n");
                                try {
                                  await navigator.clipboard.writeText(bg);
                                  setMessage("已複製研究背景與待辦");
                                } catch {
                                  window.prompt("手動複製", bg);
                                }
                              }}
                            >
                              複製研究背景與待辦
                            </button>
                            <button
                              className={muted}
                              onClick={async () => {
                                const cutoff = Date.now() - 7 * 86400000;
                                const lines = [
                                  project.title + "｜最近七天進度草稿",
                                  ...data.entries
                                    .filter(
                                      (e) =>
                                        e.project === project.id &&
                                        e.kind !== "paper" &&
                                        Date.parse(e.created_at) >= cutoff,
                                    )
                                    .map(
                                      (e) =>
                                        "新增" +
                                        kinds[e.kind] +
                                        "：" +
                                        e.title +
                                        (e.state === "done"
                                          ? "（已完成）"
                                          : ""),
                                    ),
                                  ...data.meetings
                                    .filter(
                                      (m) =>
                                        m.project === project.id &&
                                        m.status === "completed" &&
                                        Date.parse(m.meeting_at) >= cutoff &&
                                        m.summary,
                                    )
                                    .map((m) => "討論：" + m.summary),
                                  "下次討論前",
                                  ...tasks
                                    .filter((t) => t.project === project.id)
                                    .map(
                                      (t) =>
                                        "□ " +
                                        t.title +
                                        (t.due ? " · " + t.due : ""),
                                    ),
                                  "待請教教授：",
                                ];
                                try {
                                  await navigator.clipboard.writeText(
                                    lines.join("\n"),
                                  );
                                  setMessage("已複製進度草稿");
                                } catch {
                                  window.prompt("手動複製", lines.join("\n"));
                                }
                              }}
                            >
                              複製每週報告草稿
                            </button>
                          </div>
                          <details>
                            <summary>Meeting 與會議待辦</summary>
                            {data.meetings
                              .filter((m) => m.project === project.id)
                              .map((m) => (
                                <div key={m.id}>
                                  <Link
                                    href="/dashboard/meetings"
                                    className="my-3 block truncate text-cyan-200"
                                  >
                                    {(m.meeting_at?time(m.meeting_at):"範例會議")} ·{" "}
                                    {m.summary || "查看會議"}
                                  </Link>
                                  {!project.archived && (
                                    <MeetingIntelligenceLauncher
                                      meetingId={m.id}
                                    />
                                  )}
                                </div>
                              ))}
                            {data.actions
                              .filter((a) => a.project === project.id)
                              .map((a) => (
                                <Link
                                  className="block"
                                  key={a.id}
                                  href="/dashboard/actions"
                                >
                                  {a.title} {deadline(a.due)}
                                </Link>
                              ))}
                            {!project.archived && (
                              <form
                                onSubmit={form("meeting", {
                                  project: project.id,
                                })}
                                className="mt-3 space-y-3"
                              >
                                <MeetingTime />
                                <Input label="討論主題" name="summary" />
                                <button className={button}>
                                  新增私人 Meeting
                                </button>
                              </form>
                            )}
                            {!project.archived &&
                              data.meetings
                                .filter((m) => !m.project)
                                .map((m) => (
                                  <button
                                    key={m.id}
                                    className={muted}
                                    onClick={() =>
                                      save("meeting", {
                                        project: project.id,
                                        id: m.id,
                                      })
                                    }
                                  >
                                    連結 {(m.meeting_at?time(m.meeting_at):"範例會議")} 的 Meeting
                                  </button>
                                ))}
                          </details>
                        </>
                      )}
                      {!project.archived && (
                        <details>
                          <summary className="inline-flex min-h-11 cursor-pointer items-center rounded-xl bg-cyan-300 px-5 py-3 font-semibold text-slate-950 hover:bg-cyan-200 focus-visible:ring-2 focus-visible:ring-white">
                            ＋ {view === "papers" ? "新增投稿" : "新增研究紀錄"}
                          </summary>
                          <form
                            className="mt-4 space-y-4"
                            onSubmit={form("entry", {
                              project: project.id,
                              kind,
                            })}
                          >
                            {view === "projects" && (
                              <select
                                className={field}
                                aria-label="紀錄類型"
                                value={kind}
                                onChange={(e) =>
                                  setKind(e.target.value as Kind)
                                }
                              >
                                {Object.entries(kinds)
                                  .filter(([k]) => k !== "paper")
                                  .map(([v, t]) => (
                                    <option key={v} value={v}>
                                      {t}
                                    </option>
                                  ))}
                              </select>
                            )}
                            <EntryFields key={kind} kind={kind} />
                            <button className={button}>
                              新增{kinds[kind]}
                            </button>
                          </form>
                        </details>
                      )}
                    </section>
                    <div className="flex items-center gap-3">
                      <input
                        type="search"
                        className={field}
                        placeholder={
                          view === "papers"
                            ? "搜尋所有進行中專案的投稿"
                            : "搜尋專案內容"
                        }
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                      />
                      {view === "projects" && (
                        <button
                          className={muted + " shrink-0"}
                          onClick={() => setBoard(!board)}
                        >
                          {board ? "清單" : "看板"}
                        </button>
                      )}
                    </div>
                    {!filtered.length && (
                      <p className="text-slate-400">沒有符合條件的紀錄。</p>
                    )}
                    {board ? (
                      <div className="grid gap-3 xl:grid-cols-3">
                        {Object.entries(taskStates).map(([v, t]) => (
                          <div key={v} className="min-w-0 space-y-3">
                            <h3>{t}</h3>
                            {filtered
                              .filter((e) => e.state === v)
                              .map(renderEntry)}
                          </div>
                        ))}
                      </div>
                    ) : (
                      filtered.map(renderEntry)
                    )}
                    {board &&
                      filtered
                        .filter((e) => e.kind === "paper")
                        .map(renderEntry)}
                  </>
                ) : (
                  <p className={card}>
                    {showArchived
                      ? "還沒有封存專案。"
                      : "建立專案後，就可以新增研究紀錄。"}
                  </p>
                )}
              </section>
            </div>
          </>
        )}
      </fieldset>
    </main>
  );
}
