/* eslint-disable @typescript-eslint/no-explicit-any */
import OrderLessons from "@/components/admin/OrderLessons";
import BatchLessons from "@/components/admin/BatchLessons";
import Link from "@/components/NavigationLink";
import { requireAdminContext } from "@/lib/admin/authorization";
import { reportPages } from "@/lib/course/report-pages";
import CourseLessonWorkspace from "@/components/admin/CourseLessonWorkspace";
import CourseIntelligencePanels from "@/components/admin/CourseIntelligencePanels";

type Params = Promise<{ module?: string; status?: string; access?: string; q?: string; edit?: string; new?: string; view?: string; days?:string; message?: string }>;
type Course = { id: string; slug: string; title: string; is_published: boolean };
type Lesson = { updated_at:string; id: string; course_id: string; title: string; slug: string; module_key: string; description: string | null; access_level: "public_preview" | "full_course"; video_provider: string; video_external_id: string | null; video_asset_id: string | null; video_status: string; video_upload_id: string | null; material_url: string | null; sort_order: number; is_published: boolean; publication_state: "draft" | "live" | "paused" | "archived"; pause_reason: string | null };
const moduleLabels: Record<string, string> = { Research: "Research｜研究", Application: "Application｜應用", Presentation: "Presentation｜表達", Interpersonal: "Interpersonal｜互動", Direction: "Direction｜方向" };
const accessLabels = { public_preview: "公開試看", full_course: "完整課程" };
const statusLabels: Record<string, string> = { empty: "尚未上傳", uploading: "正在上傳", processing: "處理中", ready: "可播放", errored: "處理失敗" };
const stateLabels = { draft: "草稿", live: "已上架", paused: "暫停上架", archived: "已封存" };

export default async function AdminCoursePage({ searchParams }: { searchParams: Params }) {
  const params = await searchParams;
  const { admin } = await requireAdminContext("/admin/course");
  const view = params.view === "attention" || params.view === "analytics" || params.view === "questions" || params.view === "students" || params.view === "versions" ? params.view : "library";
  const db = admin as any;
  const days=view==="analytics"&&["7","30","90"].includes(params.days??"")?Number(params.days):0;
  const since=days?new Date(Date.now()-days*86400000).toISOString():null;
  const [versionsReport, rollup, coursesResult, lessonsResult] = await Promise.all([
    view==="versions" ? reportPages<any>((from,to)=>db.from("course_video_versions").select("id,lesson_id,version_number,video_provider,mux_asset_id,playback_id,status,duration_seconds,activated_at,retired_at,created_at").order("version_number", { ascending: false }).order("id").range(from,to)) : null,
    view==="analytics" ? reportPages<any>((from,to)=>db.rpc("course_learning_rollup",{p_since:since})
      .order("lesson_id").range(from,to)) : null,
    view==="library"?db.from("courses").select("id,slug,title,is_published").order("created_at", { ascending: true }):{data:[],error:null},
    db.from("course_lessons").select(view==="library"?"id,updated_at,course_id,title,slug,module_key,description,access_level,video_provider,video_external_id,video_asset_id,video_status,video_upload_id,material_url,sort_order,is_published,publication_state,pause_reason":"id,title,module_key,is_published,publication_state,video_status").order("sort_order", { ascending: true }),
  ]);
  const courses = coursesResult.data;
  const lessonRows = lessonsResult.data;
  const courseDataError = coursesResult.error ?? lessonsResult.error;
  if (courseDataError) {
    console.error("[admin/course] backend query failed", { message: courseDataError.message });
  }
  const allCourses = (courses ?? []) as Course[];
  const allLessons = (lessonRows ?? []) as Lesson[];
  const ids = allLessons.map((lesson) => lesson.id);
  const tab=params.view;
  const overview=tab==="attention" || (tab==="analytics" && rollup?.failed);
  const empty={data:[],failed:false};
  const period=(query:any)=>since?query.gte("created_at",since):query;
  const reports=await Promise.all([
    ids.length && (overview || tab==="students") ? reportPages<any>((from,to)=>period(db.from("course_view_sessions").select("lesson_id,user_id,duration_seconds,last_position_seconds,max_position_seconds,watch_time_seconds,completed_at,created_at,last_seen_at").in("lesson_id", ids)).order("created_at",{ascending:true}).order("id").range(from,to)) : empty,
    ids.length && tab==="attention" ? reportPages<any>((from,to)=>period(db.from("course_watch_segments").select("lesson_id,user_id,start_seconds,end_seconds,transition_kind").in("lesson_id", ids)).order("id").range(from,to)) : empty,
    ids.length && (overview || tab==="questions") ? reportPages<any>((from,to)=>period(db.from("course_questions").select(tab==="questions"?"id,lesson_id,video_version_id,timestamp_seconds,kind,status,body,admin_answer":"lesson_id,kind,status").in("lesson_id", ids)).order("created_at", { ascending: false }).order("id").range(from,to)) : empty,
    versionsReport ?? empty,
  ]);
  const [sessions,segments,questions,versionRows]=reports.map(report=>report.data);
  const reportFailed=reports.some(report=>report.failed);
  const query = params.q?.trim().toLowerCase() ?? "";
  const lessons = view!=="library"?[]:allLessons.filter((lesson) => (!params.module || lesson.module_key === params.module) && (!params.status || lesson.publication_state === params.status || (params.status === "published" && lesson.publication_state === "live")) && (!params.access || lesson.access_level === params.access) && (!query || `${lesson.title} ${lesson.slug}`.toLowerCase().includes(query)));
  const explicitLesson = params.edit ? allLessons.find((lesson) => lesson.id === params.edit) ?? null : null;
  const newMode = params.new === "1" || allLessons.length === 0;
  const editing = newMode ? null : explicitLesson ?? lessons[0] ?? null;
  const message = params.message==="missing-pdf"?"講義檔案無法核實，已維持暫停上架。":params.message==="stale"?"其他操作已變更這個單元，本次未覆蓋。請重新確認內容。":params.message==="published"?"單元已上架。":params.message === "saved" ? "單元內容已儲存。" : params.message === "paused" ? "已暫停上架；影片、觀看紀錄、提問與數據均保留。" : params.message === "resumed" ? "已恢復上架。" : params.message === "archived" ? "已封存；學生端不再顯示，但歷史資料仍保留。" : params.message === "restored" ? "已恢復為暫停上架，請確認後再恢復上架。" : params.message === "unpublished" ? "已取消發布，影片與課程資料仍保留。" : params.message === "removed" ? "已解除影片關聯，原檔與歷史版本仍保留。" : params.message === "deleted" ? "草稿單元已刪除。" : params.message === "delete-has-history" ? "僅能刪除無影片、版本或學習紀錄的空白草稿。" : params.message === "save-failed" ? "儲存失敗，請確認資料。" : null;
  return <section>
    <header className="rounded-[2rem] border border-white/10 bg-slate-950/80 p-6"><p className="text-xs font-semibold uppercase tracking-[0.24em] text-cyan-200">Video Course</p><div className="mt-2 flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><h1 className="text-3xl font-semibold">課程影片管理</h1><p className="mt-2 text-sm leading-6 text-slate-400">從課程庫到學習訊號，集中處理課程營運與改善。</p></div><a href="/admin/course?new=1" className="rounded-xl bg-cyan-400 px-4 py-3 text-center text-sm font-semibold text-slate-950">＋ 新增課程影片</a></div>{message ? <p className="mt-4 rounded-xl border border-cyan-300/20 bg-cyan-400/10 px-4 py-3 text-sm text-cyan-100" role="status">{message}</p> : null}</header>
    <nav aria-label="課程管理" className="mt-5 flex flex-wrap gap-2 rounded-2xl border border-white/10 bg-white/[0.035] p-2"><Link href="/admin/course" className={`rounded-xl px-4 py-2.5 text-sm font-semibold ${view === "library" ? "bg-cyan-400 text-slate-950" : "text-slate-300 hover:bg-white/[0.06]"}`}>課程庫</Link><Link href="/admin/course?view=attention" className={`rounded-xl px-4 py-2.5 text-sm font-semibold ${view === "attention" ? "bg-amber-300 text-slate-950" : "text-slate-300 hover:bg-white/[0.06]"}`}>待處理</Link><Link href="/admin/course?view=analytics" className={`rounded-xl px-4 py-2.5 text-sm font-semibold ${view === "analytics" ? "bg-cyan-400 text-slate-950" : "text-slate-300 hover:bg-white/[0.06]"}`}>學習數據</Link><Link href="/admin/course?view=students" className={`rounded-xl px-4 py-2.5 text-sm font-semibold ${view === "students" ? "bg-cyan-400 text-slate-950" : "text-slate-300 hover:bg-white/[0.06]"}`}>學生</Link><Link href="/admin/course?view=questions" className={`rounded-xl px-4 py-2.5 text-sm font-semibold ${view === "questions" ? "bg-cyan-400 text-slate-950" : "text-slate-300 hover:bg-white/[0.06]"}`}>提問</Link><Link href="/admin/course?view=versions" className={`rounded-xl px-4 py-2.5 text-sm font-semibold ${view === "versions" ? "bg-cyan-400 text-slate-950" : "text-slate-300 hover:bg-white/[0.06]"}`}>影片版本</Link></nav>
    {view==="library" && !courseDataError && <BatchLessons courses={allCourses}/> }
    {view==="library" && !courseDataError && allCourses.map(c=>{const items=allLessons.filter(x=>x.course_id===c.id).sort((a,b)=>a.sort_order-b.sort_order).map(({id,title,module_key})=>({id,title,module_key}));return items.length>0?<OrderLessons key={c.id+items.map(x=>x.id+x.module_key).join()} cid={c.id} title={c.title} items={items}/>:null})}
    {view==="analytics"&&<div className="mt-5 flex flex-wrap items-center gap-3 text-sm">
      {[7,30,90,0].map(n=><Link key={n} aria-current={days===n?"page":undefined} className={days===n?"rounded-lg bg-cyan-300 px-3 py-2 text-slate-950":"px-3 py-2 text-slate-300"} href={"/admin/course?view=analytics&days="+n}>{n?"近 "+n+" 天":"全部時間"}</Link>)}
      <span className="text-slate-400">依播放開始及回饋建立時間統計</span>
    </div>}
    {view !== "library" && (reportFailed || courseDataError) ? <p role="alert">課程資料未完整載入，請重新整理後再查看統計。</p> : view !== "library" ? <CourseIntelligencePanels totals={rollup && !rollup.failed ? rollup.data : undefined} view={view} lessons={allLessons} sessions={sessions ?? []} segments={segments ?? []} questions={questions ?? []} versions={versionRows ?? []} /> : null}
    {view==="library" && (courseDataError?<p role="alert">課程庫載入失敗，請重新整理。載入前已停用編輯。</p>:<div className="mt-5 grid gap-5 xl:grid-cols-[1.05fr_0.95fr]"><div><form className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-4 sm:flex-row"><label className="sr-only" htmlFor="course-search">搜尋課程名稱</label><input id="course-search" name="q" defaultValue={params.q} placeholder="搜尋課程名稱" className="min-w-0 flex-1 rounded-xl border border-white/10 bg-slate-950 px-3 py-2 text-sm text-white" /><select name="module" defaultValue={params.module ?? ""} aria-label="依分類篩選" className="rounded-xl border border-white/10 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">全部分類</option>{Object.entries(moduleLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select><select name="status" defaultValue={params.status ?? ""} aria-label="依狀態篩選" className="rounded-xl border border-white/10 bg-slate-950 px-3 py-2 text-sm text-white"><option value="">全部狀態</option>{Object.entries(stateLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select><button className="rounded-xl bg-blue-500 px-4 py-2 text-sm font-semibold">篩選</button></form><div className="mt-4 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]"><div className="hidden grid-cols-[1.45fr_0.85fr_0.85fr_0.8fr] gap-3 border-b border-white/10 px-4 py-3 text-xs text-slate-500 md:grid"><span>課程影片</span><span>觀看對象</span><span>上架狀態</span><span>影片狀態</span></div>{courseDataError ? <p className="p-8 text-center text-sm text-amber-200" role="alert">課程資料暫時無法載入，請檢查 staging backend 設定。</p> : lessons.length ? lessons.map((lesson) => { const selected = editing?.id === lesson.id; return <Link key={lesson.id} href={`/admin/course?edit=${lesson.id}`} aria-current={selected ? "page" : undefined} aria-label={`選擇課程影片：${lesson.title}`} className={`grid gap-3 border-b border-white/10 px-4 py-4 transition last:border-0 hover:bg-cyan-400/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 md:grid-cols-[1.45fr_0.85fr_0.85fr_0.8fr] md:items-center ${selected ? "bg-cyan-400/[0.1] shadow-[inset_3px_0_0_#67e8f9]" : ""}`}><div><div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-white">{lesson.title}</p>{selected ? <span className="rounded-full border border-cyan-300/30 px-2 py-0.5 text-[11px] text-cyan-100">目前選取</span> : null}</div><p className="mt-1 text-xs text-slate-500">{moduleLabels[lesson.module_key] ?? lesson.module_key}</p></div><p className="text-sm text-slate-300">{accessLabels[lesson.access_level]}</p><p className="text-sm font-semibold text-slate-200">{stateLabels[lesson.publication_state] ?? lesson.publication_state}</p><span className="inline-flex w-fit rounded-full border border-white/15 px-2.5 py-1 text-xs font-semibold text-slate-200">{statusLabels[lesson.video_status] ?? lesson.video_status}</span></Link>; }) : <p className="p-8 text-center text-sm text-slate-500">目前沒有符合條件的課程影片。請清除篩選或新增課程影片。</p>}</div></div><CourseLessonWorkspace key={editing?editing.id+Date.parse(editing.updated_at):(newMode ? "new" : "empty")} courses={allCourses} lesson={editing} isNewMode={newMode} defaultSortOrder={(allLessons.at(-1)?.sort_order ?? 0) + 10} /></div>)}
  </section>;
}
