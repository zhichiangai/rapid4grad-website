import Link from "next/link";
import { answerCourseQuestion, resolveCourseQuestion } from "@/app/admin/course/actions";
import { learnerSummaries, aggregateLessonIntelligence, formatWatchTime, type IntelligenceQuestion, type IntelligenceSegment, type IntelligenceSession, type IntelligenceVersion } from "@/lib/course/intelligence";

type LearningTotals = {
  lesson_id:string; learners:number|null; finished:number|null; starts:number|null;
  completed:number|null; avg_seconds:number|null; feedback:number|null;
  r50:number|null; r80:number|null; r95:number|null;
};

function summarize(row: LearningTotals) {
  const learners=row.learners ?? 0, starts=row.starts ?? 0, finishedLearners=row.finished ?? 0;
  return {
    learners, starts, finishedLearners,
    learnerRate: learners ? Math.round(finishedLearners / learners * 100) : null,
    completionRate: starts ? Math.round((row.completed ?? 0) / starts * 100) : null,
    averageWatchSeconds:row.avg_seconds, reached50:row.r50 ?? 0,
    reached80:row.r80 ?? 0, reached95:row.r95 ?? 0,
    questions:row.feedback ?? 0, unclearSignals:0,
    sampleMessage:learners === 0 ? "尚未有觀看資料" : learners < 3 ? "資料仍在累積" : null,
  };
}

type Lesson = { id: string; title: string; module_key: string; is_published: boolean; publication_state: string; video_status: string };

function StateBadge({ state }: { state: string }) {
  const label = state === "live" ? "已上架" : state === "paused" ? "暫停上架" : state === "archived" ? "已封存" : "草稿";
  const style = state === "live" ? "border-emerald-300/25 bg-emerald-300/10 text-emerald-100" : state === "paused" ? "border-amber-300/25 bg-amber-300/10 text-amber-100" : "border-white/15 text-slate-300";
  return <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${style}`}>{label}</span>;
}

function QuestionActions({ question }: { question: IntelligenceQuestion }) {
  if (!question.id || question.status === "resolved") return null;
  return <div className="mt-4 flex flex-wrap gap-3 border-t border-white/10 pt-4">
    {question.kind === "question" && question.status === "open" ? <form action={answerCourseQuestion} className="flex min-w-[min(100%,32rem)] flex-1 gap-2"><input type="hidden" name="questionId" value={question.id} /><label className="sr-only" htmlFor={`answer-${question.id}`}>回答學生</label><input id={`answer-${question.id}`} name="answer" required placeholder="輸入給學生的回答" className="min-w-0 flex-1 rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-sm text-white" /><button type="submit" className="rounded-lg bg-cyan-400 px-3 py-2 text-xs font-semibold text-slate-950">回答</button></form> : null}
    {question.status === "answered" && question.admin_answer ? <p className="w-full rounded-lg border border-cyan-300/15 bg-cyan-300/[0.06] px-3 py-2 text-sm text-cyan-50">管理者回答：{question.admin_answer}</p> : null}
    <form action={resolveCourseQuestion}><input type="hidden" name="questionId" value={question.id} /><button type="submit" className="rounded-lg border border-emerald-300/25 px-3 py-2 text-xs font-semibold text-emerald-100">標記已解決</button></form>
  </div>;
}

export default function CourseIntelligencePanels({ view, lessons, sessions, segments, questions, versions, totals }: { totals?: LearningTotals[]; view: "attention" | "analytics" | "questions" | "students" | "versions"; lessons: Lesson[]; sessions: IntelligenceSession[]; segments: IntelligenceSegment[]; questions: IntelligenceQuestion[]; versions: IntelligenceVersion[] }) {

  if (view === "students") return <section className="mt-5 rounded-2xl border border-white/10 bg-white/[0.035] p-5"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-200">Learners</p><h2 className="mt-2 text-xl font-semibold">學生學習狀態</h2><p className="mt-2 text-sm text-slate-400">僅供具權限的管理員檢視；學生以匿名識別碼顯示，不在頁面暴露 Email。</p><div className="mt-5 grid gap-3 lg:grid-cols-2">{sessions.length ? learnerSummaries(sessions).map((session) => { const lesson = lessons.find((item) => item.id === session.lesson_id); const status = session.completed_at ? "已完成" : session.watch_time_seconds > 0 ? "觀看中" : "尚未開始"; return <article key={`${session.lesson_id}:${session.user_id}`} className="rounded-xl border border-white/10 bg-slate-950/50 p-4"><div className="flex items-start justify-between gap-3"><div><p className="font-semibold text-white">{lesson?.title ?? "課程單元"}</p><p className="mt-1 text-xs text-slate-500">學生 {session.user_id.slice(0, 8)}…</p></div><span className="rounded-full border border-cyan-300/20 px-2.5 py-1 text-xs text-cyan-100">{status}</span></div><div className="mt-4 grid grid-cols-3 gap-3 text-sm"><p><span className="block text-xs text-slate-500">累計觀看</span>{formatWatchTime(session.watch_time_seconds)}</p><p><span className="block text-xs text-slate-500">最近播放位置</span>{formatWatchTime(session.last_position_seconds)}</p><p><span className="block text-xs text-slate-500">最後活動</span>{session.last_seen_at ? new Date(session.last_seen_at).toLocaleDateString("zh-TW",{timeZone:"Asia/Taipei"}) : "-"}</p></div></article>; }) : <p className="rounded-xl border border-white/10 p-5 text-sm text-slate-400">目前沒有學生觀看資料。</p>}</div></section>;
  if (view === "versions") return (
    <section className="mt-5 rounded-2xl border border-white/10 bg-white/[0.035] p-5">
      <h2 className="text-xl font-semibold">影片版本</h2>
      <p className="mt-2 text-sm text-slate-400">選擇一個版本查看觀看紀錄與講義。新版上傳後，需另外選用才會切換。</p>
      <div className="mt-5 space-y-3">
        {versions.map(version => {
          const lesson = lessons.find(item => item.id === version.lesson_id);
          const playable = version.playback_id && ["ready","retired"].includes(version.status);
          const label = version.status === "errored" ? "處理失敗" : version.status === "processing" ? "轉檔中"
            : !playable ? "尚無可播放檔案" : version.status === "retired" ? "歷史版本" : "可預覽";
          const target = "/admin/course/versions?lesson="+encodeURIComponent(version.lesson_id);
          return <Link key={version.id} href={target+(playable?"&preview="+encodeURIComponent(version.id):"#version-"+version.id)}
            className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/10 bg-slate-950/50 p-4 hover:border-cyan-300 focus-visible:outline-cyan-300">
            <div><p className="font-semibold text-white">{lesson?.title ?? "課程單元"} · V{version.version_number}</p>
              <p className="mt-1 text-sm text-slate-400">{label} · {new Date(version.created_at).toLocaleDateString("zh-TW",{timeZone:"Asia/Taipei"})}</p>
            </div>
            <span className="text-sm font-semibold text-cyan-300">{playable?"預覽與管理":"查看版本詳情"} →</span>
          </Link>;
        })}
        {!versions.length && <p>目前沒有影片版本紀錄。</p>}
      </div>
    </section>
  );
  if (view === "questions") return <section className="mt-5 rounded-2xl border border-white/10 bg-white/[0.035] p-5"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-200">Questions</p><h2 className="mt-2 text-xl font-semibold">學生提問</h2><p className="mt-2 text-sm text-slate-400">依課程與時間點整理問題和「這段看不懂」訊號；回答與解決會保留處理狀態。</p></div><div className="mt-5 space-y-3">{questions.length ? questions.map((question, index) => { const lesson = lessons.find((item) => item.id === question.lesson_id); return <article key={question.id ?? `${question.lesson_id}-${question.timestamp_seconds}-${index}`} className="rounded-xl border border-white/10 bg-slate-950/50 p-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="font-semibold text-white">{lesson?.title ?? "課程單元"}</p><p className="mt-1 text-sm text-cyan-100">{Math.floor(question.timestamp_seconds / 60)}:{String(question.timestamp_seconds % 60).padStart(2, "0")} · {question.kind === "unclear" ? "這段看不懂" : "學生提問"}</p></div><span className="text-xs text-slate-500">{question.status === "open" ? "待處理" : question.status === "answered" ? "已回答" : "已解決"}</span></div>{question.body ? <p className="mt-3 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-sm leading-6 text-slate-200">{question.body}</p> : null}{question.video_version_id?<Link className="text-cyan-300" href={`/admin/course/versions?lesson=${question.lesson_id}&preview=${question.video_version_id}&t=${question.timestamp_seconds}`}>從提問時間預覽原版 →</Link>:<span className="text-sm text-slate-400">未記錄影片版本，請先比對內容。</span>}<QuestionActions question={question} /></article>; }) : <p className="rounded-xl border border-white/10 p-5 text-sm text-slate-400">目前沒有學生提問。</p>}</div></section>;
  const byLesson=<T extends {lesson_id:string},>(rows:T[])=>{
    const grouped=new Map<string,T[]>();
    for(const row of rows){
      const bucket=grouped.get(row.lesson_id);
      if(bucket)bucket.push(row);else grouped.set(row.lesson_id,[row]);
    }
    return grouped;
  };
  const plays=byLesson(sessions),clips=byLesson(segments),feedback=byLesson(questions);
  const summaries = new Map(totals?.map(row=>[row.lesson_id,summarize(row)]));
  const metrics=lessons.map(lesson=>({lesson,metric:{...aggregateLessonIntelligence(
    lesson.id,plays.get(lesson.id)??[],clips.get(lesson.id)??[],feedback.get(lesson.id)??[]
  ),...summaries.get(lesson.id)}}));
  if (view === "analytics") return <section className="mt-5 rounded-2xl border border-white/10 bg-white/[0.035] p-5"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-200">Learning Analytics</p><h2 className="mt-2 text-xl font-semibold">學習數據</h2><p className="my-3 text-sm text-slate-400">每單元跨版本去重。學員完成率以至少完成一次的人數計算，播放完成率以播放次數計算。到達進度包含快轉。</p><div className="mt-5 overflow-x-auto"><table className="w-full min-w-[720px] text-left text-sm"><thead className="text-xs text-slate-500"><tr><th className="px-3 py-3">課程</th><th>觀看人數</th><th>完成人數</th><th>學員完成率</th><th>播放次數</th><th>播放完成率</th><th>每次平均</th><th>到達 50%</th><th>到達 80%</th><th>到達 95%</th><th>提問與回饋</th></tr></thead><tbody>{metrics.map(({ lesson, metric }) => <tr key={lesson.id} className="border-t border-white/10"><td className="px-3 py-4"><p className="font-semibold text-white">{lesson.title}</p><div className="mt-2 flex flex-wrap gap-2"><StateBadge state={lesson.publication_state} />{metric.sampleMessage ? <span className="text-xs text-slate-500">{metric.sampleMessage}</span> : null}</div></td><td className="text-slate-300">{metric.learners}</td><td>{metric.finishedLearners}</td><td>{metric.learnerRate===null?"–":metric.learnerRate+"%"}</td><td>{metric.starts}</td><td className="text-slate-300">{metric.completionRate === null ? "-" : `${metric.completionRate}%`}</td><td className="text-slate-300">{formatWatchTime(metric.averageWatchSeconds)}</td><td className="text-slate-300">{metric.reached50}</td><td className="text-slate-300">{metric.reached80}</td><td>{metric.reached95}</td><td className="text-slate-300">{metric.questions + metric.unclearSignals}</td></tr>)}</tbody></table></div></section>;
  const attention = metrics.filter(({ metric }) => metric.openSignals > 0 || (metric.learners >= 5 && (metric.replayViewers >= 3 || metric.unfinished >= 3)));
  return <section className="mt-5 rounded-2xl border border-amber-300/20 bg-amber-300/[0.04] p-5"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-100">Attention Center</p><h2 className="mt-2 text-xl font-semibold">待處理</h2><p className="mt-2 text-sm text-slate-400">待處理回饋直接列出。至少 5 人觀看、其中 3 人有相同行為時才提供建議。</p><div className="mt-5 space-y-3">{attention.length ? attention.map(({ lesson, metric }) => <article key={lesson.id} className="rounded-xl border border-white/10 bg-slate-950/50 p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold text-white">{lesson.title}</h3><p className="mt-2 text-sm text-slate-300">{[metric.openSignals && metric.openSignals+" 則待處理回饋",metric.learners>=5 && metric.replayViewers>=3 && metric.replayViewers+" 人回看，建議檢查版本熱區",metric.learners>=5 && metric.unfinished>=3 && metric.unfinished+" 人尚未完成，可檢查章節長度"].filter(Boolean).join(" · ")}</p></div><StateBadge state={lesson.publication_state} /></div><div className="mt-4 flex flex-wrap gap-2"><Link href={`/admin/course?edit=${lesson.id}`} className="rounded-lg border border-cyan-300/25 px-3 py-2 text-xs font-semibold text-cyan-100">查看課程</Link><Link className="text-cyan-300" href={"/admin/course/versions?lesson="+lesson.id}>版本熱區</Link><Link href={`/admin/course?view=analytics&edit=${lesson.id}`} className="rounded-lg border border-white/10 px-3 py-2 text-xs font-semibold text-slate-200">查看數據</Link><Link href={`/admin/course?view=questions&edit=${lesson.id}`} className="rounded-lg border border-white/10 px-3 py-2 text-xs font-semibold text-slate-200">查看提問</Link></div></article>) : <p className="rounded-xl border border-emerald-300/20 bg-emerald-300/[0.05] p-5 text-sm text-emerald-100">目前沒有需要立即處理的學習訊號。</p>}</div></section>;
}
