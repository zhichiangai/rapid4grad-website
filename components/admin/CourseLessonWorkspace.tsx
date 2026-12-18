"use client";

import CourseMutationForm from "./CourseMutationForm";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { archiveCourseLesson, createDraftCourseLesson, deleteDraftCourseLesson, pauseCourseLesson, removeCourseLessonVideo, restoreArchivedCourseLesson, resumeCourseLesson, saveCourseLesson, unpublishCourseLesson } from "@/app/admin/course/actions";
import MuxVideoUploader from "./MuxVideoUploader";

type Course = { id: string; slug: string; title: string; is_published: boolean };
type Lesson = { updated_at:string; id: string; course_id: string; title: string; slug: string; module_key: string; description: string | null; access_level: "public_preview" | "full_course"; video_provider: string; video_external_id: string | null; video_asset_id: string | null; video_upload_id: string | null; video_status: string; material_url: string | null; sort_order: number; is_published: boolean; publication_state?: "draft" | "live" | "paused" | "archived"; pause_reason?: string | null };
const modules = { Research: "Research｜研究", Application: "Application｜應用", Presentation: "Presentation｜表達", Interpersonal: "Interpersonal｜互動", Direction: "Direction｜方向" };
const accesses = { public_preview: "公開試看", full_course: "完整課程" };
const videoLabels: Record<string, string> = { empty: "尚未上傳", uploading: "處理中", processing: "處理中", ready: "可播放", errored: "需要處理" };
const videoStyles: Record<string, string> = { empty: "border-white/15 bg-white/[0.04] text-slate-300", uploading: "border-amber-300/25 bg-amber-300/10 text-amber-100", processing: "border-amber-300/25 bg-amber-300/10 text-amber-100", ready: "border-emerald-300/25 bg-emerald-300/10 text-emerald-100", errored: "border-red-300/25 bg-red-300/10 text-red-100" };

export default function CourseLessonWorkspace({ courses, lesson, isNewMode, defaultSortOrder }: { courses: Course[]; lesson: Lesson | null; isNewMode: boolean; defaultSortOrder: number }) {
  const router = useRouter();
  function navigateAfter(action:(form:FormData)=>Promise<string>){
    return async(form:FormData)=>{
      const target=await action(form);
      if(target.startsWith("/admin/course?"))window.location.replace(target);
    };
  }
  const [saveError,submitLesson,saving]=useActionState(async(previous:string,form:FormData)=>{
    const result=await saveCourseLesson(previous,form);
    if(!result.startsWith("/admin/course?"))return result;
    window.location.replace(result);
    return "";
  },"");
  const [lessonId, setLessonId] = useState(lesson?.id ?? "");
  const [courseId, setCourseId] = useState(lesson?.course_id ?? courses[0]?.id ?? "");
  const [title, setTitle] = useState(lesson?.title ?? "");
  const [moduleKey, setModuleKey] = useState(lesson?.module_key ?? "Research");
  const [accessLevel, setAccessLevel] = useState<Lesson["access_level"]>(lesson?.access_level ?? "full_course");
  const [description, setDescription] = useState(lesson?.description ?? "");
  const [materialUrl, setMaterialUrl] = useState(lesson?.material_url ?? "");
  const [error, setError] = useState<string | null>(null);
  const [draftReady, setDraftReady] = useState(Boolean(lesson?.id));
  const [stamp,setStamp]=useState(lesson?.updated_at??"");
  const [draftOrder,setDraftOrder]=useState(defaultSortOrder);
  const [creating,setCreating]=useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  useEffect(() => {
    if (!lesson || lesson.id === lessonId) return;
    setLessonId(lesson.id);
    setCourseId(lesson.course_id);
    setTitle(lesson.title);
    setModuleKey(lesson.module_key);
    setAccessLevel(lesson.access_level);
    setDescription(lesson.description ?? "");
    setMaterialUrl(lesson.material_url ?? "");
    setDraftReady(true);
    setPendingFile(null);
    setError(null);
  }, [lesson, lessonId]);
  const selectedCourse = courses.find((course) => course.id === courseId);
  const videoStatus = lesson?.video_status ?? "empty";
  const videoLabel = videoLabels[videoStatus] ?? videoStatus;
  const learnerSurface = selectedCourse?.slug === "rapid4grad-core" && selectedCourse.is_published ? "課程學習中心 /learn" : "目前這個課程尚未配置學生端入口";
  const audience = accessLevel === "public_preview" ? "公開試看" : "完整課程";
  const audienceHelp = accessLevel === "public_preview" ? "可依現有公開試看規則觀看。" : "限具完整課程權限的使用者。";
  const ensureDraft = async (file?: File) => {
    if (lessonId) return lessonId;
    if(creating)return null;setCreating(true);
    try{
    setError(null);
    const data = new FormData();
    data.set("courseId", courseId); data.set("title", title); data.set("moduleKey", moduleKey); data.set("accessLevel", accessLevel); data.set("description", description); data.set("materialUrl", materialUrl);
    const result = await createDraftCourseLesson(data);
    if (!result.success) { setError(result.error); return null; }
    setStamp(result.updatedAt);setDraftOrder(result.sortOrder);
    setPendingFile(file ?? null); setLessonId(result.lessonId); setDraftReady(true); return result.lessonId;
    }catch{setError("無法建立草稿，請重試");return null}finally{setCreating(false)}
  };

  if (!lesson && !isNewMode) {
    return <section className="h-fit rounded-2xl border border-white/10 bg-slate-950/80 p-6" aria-live="polite"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-200">Course Library</p><h2 className="mt-2 text-xl font-semibold">沒有符合篩選條件的課程影片</h2><p className="mt-3 text-sm leading-6 text-slate-400">請清除篩選以查看課程庫，或建立一個新的課程影片。</p><Link href="/admin/course?new=1" className="mt-5 inline-flex rounded-xl bg-cyan-400 px-4 py-3 text-sm font-semibold text-slate-950">＋ 新增課程影片</Link></section>;
  }

  const isPublished = Boolean(lesson?.is_published);
  const publicationState = lesson?.publication_state ?? (isPublished ? "live" : "draft");
  const isReady = videoStatus === "ready";
  return <CourseMutationForm action={submitLesson} className="h-fit rounded-2xl border border-white/10 bg-slate-950/80 p-5 sm:p-6">
    <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-200">{lesson ? "COURSE LESSON" : "NEW LESSON"}</p><h2 className="mt-2 text-2xl font-semibold">{lesson ? lesson.title : "新增課程影片"}</h2><p className="mt-2 text-sm text-slate-400">{lesson ? "先確認上架狀態，再處理影片與基本資料。" : "填寫標題後選擇影片，系統會自動建立草稿。"}</p></div><Link href="/admin/course" className="shrink-0 text-xs text-slate-400 hover:text-white">返回課程庫</Link></div>
    {/* Enter should save metadata, never publish, pause or remove a lesson. */}
    <button type="submit" hidden disabled={!lesson||saving||saveError==="stale"}>儲存單元內容</button>
    <input type="hidden" name="lessonId" value={lessonId} /><input type="hidden" name="slug" value={lesson?.slug ?? ""} /><input type="hidden" name="expectedTime" value={stamp}/><input type="hidden" name="sortOrder" value={lesson?.sort_order ?? draftOrder} /><input type="hidden" name="videoProvider" value="mux" /><input type="hidden" name="muxPlaybackId" value={lesson?.video_external_id ?? ""} /><input type="hidden" name="publicationState" value={publicationState} />

    {lesson ? <section className="mt-6 rounded-2xl border border-cyan-300/20 bg-cyan-400/[0.06] p-4" aria-labelledby="course-operational-status"><div className="flex flex-wrap items-start justify-between gap-4"><div><p id="course-operational-status" className="text-xs font-semibold uppercase tracking-[0.16em] text-cyan-200">目前營運狀態</p><div className="mt-3 flex flex-wrap gap-2"><span className={`rounded-full border px-3 py-1 text-xs font-semibold ${publicationState === "live" ? "border-emerald-300/25 bg-emerald-300/10 text-emerald-100" : "border-amber-300/25 bg-amber-300/10 text-amber-100"}`}>{publicationState === "live" ? "已上架" : publicationState === "paused" ? "暫停上架" : publicationState === "archived" ? "已封存" : "草稿"}</span><span className={`rounded-full border px-3 py-1 text-xs font-semibold ${videoStyles[videoStatus] ?? "border-white/15 text-slate-200"}`}>{videoLabel}</span><span className="rounded-full border border-white/15 bg-white/[0.04] px-3 py-1 text-xs font-semibold text-slate-200">{audience}</span></div>{lesson.pause_reason ? <p className="mt-3 text-sm text-amber-100">暫停原因：{lesson.pause_reason}</p> : null}</div><div className="flex flex-wrap gap-2"><span className="sr-only">課程操作</span>{isReady ? <Link href={`/admin/course/preview?lessonId=${lesson.id}`} target="_blank" rel="noreferrer" className="rounded-xl bg-cyan-400 px-4 py-2.5 text-sm font-semibold text-slate-950">預覽</Link> : null}{isReady && publicationState === "draft" ? <button type="submit" disabled={saving||saveError==="stale"} name="isPublished" value="on" className="rounded-xl bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-slate-950">發布課程</button> : null}{publicationState === "live" ? <><button type="submit" formAction={navigateAfter(pauseCourseLesson)} name="pauseReason" value="內容需要修正" className="rounded-xl border border-amber-300/30 px-4 py-2.5 text-sm font-semibold text-amber-100">暫停上架</button><button type="submit" formAction={navigateAfter(archiveCourseLesson)} className="rounded-xl border border-white/15 px-4 py-2.5 text-sm font-semibold text-slate-300">封存</button></> : null}{publicationState === "paused" ? <button type="submit" disabled={!isReady} formAction={navigateAfter(resumeCourseLesson)} className="rounded-xl bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-slate-950">恢復上架</button> : null}{publicationState === "archived" ? <button type="submit" formAction={navigateAfter(restoreArchivedCourseLesson)} className="rounded-xl border border-amber-300/30 px-4 py-2.5 text-sm font-semibold text-amber-100">恢復為暫停上架</button> : null}{publicationState === "live" ? <button type="submit" formAction={navigateAfter(unpublishCourseLesson)} className="rounded-xl border border-amber-300/30 px-4 py-2.5 text-sm font-semibold text-amber-100">取消發布</button> : null}</div></div><div className="mt-5 grid gap-4 border-t border-white/10 pt-4 text-sm sm:grid-cols-3"><p><span className="text-slate-500">上架狀態</span><br /><strong className={publicationState === "live" ? "text-emerald-100" : "text-amber-100"}>{publicationState === "live" ? "已上架" : publicationState === "paused" ? "暫停上架" : publicationState === "archived" ? "已封存" : "草稿"}</strong></p><p><span className="text-slate-500">觀看對象</span><br /><strong className="text-white">{audience}</strong><span className="mt-1 block text-xs leading-5 text-slate-400">{audienceHelp}</span></p><p><span className="text-slate-500">學生顯示位置</span><br /><strong className="text-white">{publicationState === "live" ? learnerSurface : "目前不顯示於學生端"}</strong></p></div>{!isReady && videoStatus === "processing" ? <p className="mt-4 rounded-xl border border-amber-300/20 bg-amber-300/[0.06] px-3 py-2 text-sm text-amber-100">影片正在處理中，完成後才可以預覽或發布。</p> : null}{!isReady && videoStatus === "empty" ? <p className="mt-4 rounded-xl border border-white/10 px-3 py-2 text-sm text-slate-300">尚未上傳影片，請在下方影片區選擇影片。</p> : null}{!isReady && videoStatus === "errored" ? <p className="mt-4 rounded-xl border border-red-300/20 bg-red-300/[0.06] px-3 py-2 text-sm text-red-100">影片需要處理，請重新選擇影片。</p> : null}</section> : null}

    <section className="mt-6" aria-labelledby="course-basic-info"><div className="flex items-baseline justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Basic Information</p><h3 id="course-basic-info" className="mt-1 text-lg font-semibold">基本資料</h3></div><span className="text-xs text-slate-500">上架前可隨時修改</span></div><label className="mt-4 block text-sm text-slate-300">課程<select name="courseId" value={courseId} onChange={(event) => setCourseId(event.target.value)} required className="mt-2 w-full rounded-xl border border-white/10 bg-slate-900 px-3 py-3 text-sm text-white">{courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}</select></label><label className="mt-4 block text-sm text-slate-300">標題<input name="title" value={title} onChange={(event) => setTitle(event.target.value)} required maxLength={500} className="mt-2 w-full rounded-xl border border-white/10 bg-slate-900 px-3 py-3 text-sm text-white" /></label><div className="mt-4 grid gap-4 sm:grid-cols-2"><label className="block text-sm text-slate-300">分類<select name="moduleKey" value={moduleKey} onChange={(event) => setModuleKey(event.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-slate-900 px-3 py-3 text-sm text-white">{Object.entries(modules).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label><label className="block text-sm text-slate-300">觀看對象<select name="accessLevel" value={accessLevel} onChange={(event) => setAccessLevel(event.target.value as keyof typeof accesses)} className="mt-2 w-full rounded-xl border border-white/10 bg-slate-900 px-3 py-3 text-sm text-white">{Object.entries(accesses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select><span className="mt-2 block text-xs leading-5 text-slate-500">{audienceHelp}</span></label></div><label className="mt-4 block text-sm text-slate-300">描述<textarea name="description" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={4000} rows={4} className="mt-2 w-full rounded-xl border border-white/10 bg-slate-900 px-3 py-3 text-sm text-white" /></label></section>

    {lessonId && <Link className="block py-4 text-cyan-300" href={"/admin/course/versions?lesson="+lessonId}>版本紀錄 · 預覽、選用或回復影片 →</Link>}
    {draftReady && lessonId ? <MuxVideoUploader lessonId={lessonId} currentStatus={lesson?.video_status ?? "empty"} currentPlaybackId={lesson?.video_external_id ?? null} initialFile={pendingFile} onComplete={() => { if (!lesson) router.replace(`/admin/course?edit=${lessonId}`); else router.refresh(); }} /> : <section className="mt-6 rounded-2xl border border-dashed border-cyan-300/30 bg-cyan-400/[0.04] p-5" aria-labelledby="new-course-video-title"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-cyan-200">影片</p><h3 id="new-course-video-title" className="mt-1 text-lg font-semibold">選擇影片並上傳</h3><p className="mt-2 text-sm leading-6 text-slate-400">選擇 MP4 / H.264 影片；系統會先自動建立草稿，再直接安全傳送至 Mux。</p><input disabled={creating} id="new-course-video" type="file" accept="video/mp4,video/webm,.mp4,.webm" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; if (file) void ensureDraft(file); }} /><label htmlFor="new-course-video" className={`mt-4 inline-flex rounded-xl bg-cyan-400 px-4 py-2.5 text-sm font-semibold text-slate-950 ${!title.trim() || !courseId ? "pointer-events-none opacity-40" : "cursor-pointer"}`}>選擇影片</label>{error ? <p className="mt-3 text-sm text-red-200" role="alert">{error}</p> : null}</section>}

    {lesson ? <><details className="mt-5 rounded-xl border border-white/10 p-4"><summary className="cursor-pointer text-sm font-semibold text-slate-200">進階設定</summary><label className="mt-3 block text-sm text-slate-300">教材 URL（選填）<input name="materialUrl" value={materialUrl} onChange={(event) => setMaterialUrl(event.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-slate-900 px-3 py-3 text-sm text-white" /></label><p className="mt-3 text-xs leading-5 text-slate-500">Slug、影片服務與 Playback ID 由系統管理；這些技術欄位不影響日常上架操作。</p></details><details className="mt-4 rounded-xl border border-amber-300/20 p-4"><summary className="cursor-pointer text-sm font-semibold text-amber-100">更多操作</summary><p className="mt-2 text-xs leading-5 text-slate-400">移除影片會保留課程單元；已發布單元會先取消發布，避免留下沒有影片的公開課程。</p><button type="submit" formAction={navigateAfter(removeCourseLessonVideo)} name="confirmPublishedRemove" value={isPublished ? "on" : undefined} disabled={videoStatus === "processing" || videoStatus === "uploading" || videoStatus === "empty"} className="mt-3 rounded-lg border border-amber-300/30 px-3 py-2 text-xs font-semibold text-amber-100 disabled:cursor-not-allowed disabled:opacity-40">{isPublished ? "取消發布並移除影片" : videoStatus === "empty" ? "尚未有可移除的影片" : "移除影片"}</button></details><details className="mt-4 rounded-xl border border-red-300/20 p-4"><summary className="cursor-pointer text-sm font-semibold text-red-100">危險操作</summary><p className="mt-2 text-xs leading-5 text-slate-400">只允許刪除草稿；有觀看歷史或影片仍在處理時，系統會阻止刪除。</p><button type="submit" formAction={navigateAfter(deleteDraftCourseLesson)} name="confirmDelete" value="on" disabled={isPublished || videoStatus === "processing" || videoStatus === "uploading"} className="mt-3 rounded-lg border border-red-300/30 px-3 py-2 text-xs font-semibold text-red-100 disabled:cursor-not-allowed disabled:opacity-40">刪除草稿單元</button></details></> : null}
    {saveError && <div role="alert" className="my-3 rounded-xl border border-amber-300/30 p-4 text-amber-100">
      {saveError==="stale"?<><p>其他分頁已更新這個單元。你的修改仍在本頁，沒有覆蓋新版本。</p>
      <a className="mt-2 inline-block underline" href={"/admin/course?edit="+lessonId} target="_blank" rel="noopener noreferrer">另開最新版比對 →</a></>:saveError}
    </div>}
    {error ? <p className="mt-3 text-sm text-red-200" role="alert">{error}</p> : null}<div className="mt-5 flex flex-wrap gap-3"><button disabled={!lesson || !courses.length || saving || saveError==="stale"} className="rounded-xl border border-cyan-300/20 px-4 py-3 text-sm font-semibold text-cyan-100 disabled:cursor-not-allowed disabled:opacity-40">{saving?"儲存中…":"儲存變更"}</button>{!lesson ? <p className="self-center text-xs text-slate-500">選擇影片時會自動建立草稿，不需要先儲存。</p> : null}</div>
  </CourseMutationForm>;
}
