"use server";
/* eslint-disable @typescript-eslint/no-explicit-any */

import {verifiedHandout} from "@/lib/course/verified-handout";
import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdminContext } from "@/lib/admin/authorization";
import { isValidMuxPlaybackId } from "@/lib/course/mux";


const MODULE_KEYS = ["Research", "Application", "Presentation", "Interpersonal", "Direction"] as const;
const ACCESS_LEVELS = ["public_preview", "full_course"] as const;
const VIDEO_PROVIDERS = ["mux", "html5"] as const;

function value(formData: FormData, key: string, max = 500) {
  const raw = formData.get(key);
  return typeof raw === "string" ? raw.trim().slice(0, max) : "";
}

function parseLesson(formData: FormData) {
  const title = value(formData, "title");
  const slug = value(formData, "slug", 120).toLowerCase();
  const moduleKey = value(formData, "moduleKey", 40);
  const accessLevel = value(formData, "accessLevel", 30);
  const videoProvider = value(formData, "videoProvider", 20) || "mux";
  const muxPlaybackId = value(formData, "muxPlaybackId", 256);
  const videoSource = value(formData, "videoSource", 2048);
  const materialUrl = value(formData, "materialUrl", 2048);
  const description = value(formData, "description", 4000);
  const sortOrderRaw = value(formData, "sortOrder", 12);
  const sortOrder = /^\d+$/.test(sortOrderRaw) ? Number(sortOrderRaw) : NaN;
  const isPublished = formData.get("isPublished") === "on";
  const publicationState = value(formData, "publicationState", 20) || (isPublished ? "live" : "draft");
  const lessonId = value(formData, "lessonId", 80);
  return { title, slug, moduleKey, accessLevel, videoProvider, muxPlaybackId, videoSource, materialUrl, description, sortOrder, isPublished, publicationState, lessonId };
}

function validUrl(valueToCheck: string, allowEmpty = true) {
  if (!valueToCheck && allowEmpty) return true;
  try {
    const url = new URL(valueToCheck);
    const pathname = url.pathname.toLowerCase();
    return url.protocol === "https:" && (pathname.endsWith(".mp4") || pathname.endsWith(".webm"));
  } catch {
    return false;
  }
}

function validMaterialUrl(valueToCheck: string) {
  if (!valueToCheck) return true;
  if (valueToCheck.startsWith("/") && !valueToCheck.startsWith("//")) return true;
  try {
    return new URL(valueToCheck).protocol === "https:";
  } catch {
    return false;
  }
}

function automaticSlug(title: string) {
  const slug = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 96);
  return slug || `lesson-${crypto.randomUUID().slice(0, 8)}`;
}

async function nextSortOrder(admin: Awaited<ReturnType<typeof requireAdminContext>>["admin"]) {
  const { data } = await admin.from("course_lessons").select("sort_order").order("sort_order", { ascending: false }).limit(1).maybeSingle();
  return ((data?.sort_order ?? 0) + 10);
}

export async function createDraftCourseLesson(formData: FormData) {
  const { admin } = await requireAdminContext("/admin/course");
  const courseId = value(formData, "courseId", 80);
  const title = value(formData, "title");
  const moduleKey = value(formData, "moduleKey", 40) || "Research";
  const accessLevel = value(formData, "accessLevel", 30) || "public_preview";
  const description = value(formData, "description", 4000);
  const materialUrl = value(formData, "materialUrl", 2048);
  if (!courseId || !title || !MODULE_KEYS.includes(moduleKey as (typeof MODULE_KEYS)[number]) || !ACCESS_LEVELS.includes(accessLevel as (typeof ACCESS_LEVELS)[number]) || !validMaterialUrl(materialUrl)) {
    return { success: false as const, error: "請先輸入課程標題並確認基本資料。" };
  }
  const { data: course } = await admin.from("courses").select("id").eq("id", courseId).maybeSingle();
  if (!course) return { success: false as const, error: "找不到指定課程。" };
  let slug = automaticSlug(title);
  const { data: collision } = await admin.from("course_lessons").select("id").eq("slug", slug).maybeSingle();
  if (collision) slug = `${slug}-${crypto.randomUUID().slice(0, 6)}`;
  const { data, error } = await admin.from("course_lessons").insert({
    course_id: courseId,
    title,
    slug,
    module_key: moduleKey,
    description: description || null,
    access_level: accessLevel as (typeof ACCESS_LEVELS)[number],
    video_provider: "mux",
    video_external_id: null,
    video_status: "empty",
    material_url: materialUrl || null,
    sort_order: await nextSortOrder(admin),
    is_published: false,
  }).select("id,updated_at,sort_order").single();
  if (error || !data) {
    console.error("[admin-course] Draft creation failed", { code: error?.code });
    return { success: false as const, error: "目前無法建立課程草稿。" };
  }
  revalidatePath("/admin/course");
  return { success: true as const, lessonId: data.id,updatedAt:data.updated_at,sortOrder:data.sort_order };
}

export async function saveCourseLesson(_previous:string,formData: FormData):Promise<string> {
  const { admin } = await requireAdminContext("/admin/course");
  const courseId = value(formData, "courseId", 80);
  const lesson = parseLesson(formData);
  const current = lesson.lessonId
    ? (await (admin as SupabaseClient).from("course_lessons").select("video_provider,video_external_id,video_status,is_published,publication_state,handout_id").eq("id", lesson.lessonId).eq("course_id", courseId).maybeSingle()).data
    : null;
  if(lesson.isPublished&&current?.publication_state!=="draft")return "請從目前的上架狀態重新確認發布。";
  if(lesson.isPublished&&current?.handout_id&&!(await verifiedHandout(admin as SupabaseClient,lesson.lessonId,current.handout_id)))return "講義檔案無法核實，請先確認原檔再發布。";
  if(current?.is_published) lesson.isPublished=true;
  if(current)lesson.publicationState=current.publication_state;
  const validProvider = VIDEO_PROVIDERS.includes(lesson.videoProvider as (typeof VIDEO_PROVIDERS)[number]);
  const playbackId = lesson.videoProvider === "mux" ? (current?.video_provider === "mux" ? current.video_external_id ?? "" : "") : lesson.videoSource;
  const muxReady = lesson.videoProvider === "mux" && current?.video_status === "ready" && Boolean(playbackId);
  const validVideo = lesson.videoProvider === "mux" ? (!lesson.isPublished || (muxReady && isValidMuxPlaybackId(playbackId))) : validUrl(playbackId, !lesson.isPublished);
  const valid = lesson.title.length > 0 && lesson.slug.length > 0 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(lesson.slug) && MODULE_KEYS.includes(lesson.moduleKey as (typeof MODULE_KEYS)[number]) && ACCESS_LEVELS.includes(lesson.accessLevel as (typeof ACCESS_LEVELS)[number]) && validProvider && validVideo && validMaterialUrl(lesson.materialUrl) && Number.isSafeInteger(lesson.sortOrder) && lesson.sortOrder >= 0;
  if (!courseId || (lesson.lessonId && !current) || !valid) return "請確認單元、標題、教材網址及影片狀態。";

  const publicationState = lesson.isPublished
    ? "live"
    : lesson.publicationState === "paused" || lesson.publicationState === "archived"
      ? lesson.publicationState
      : "draft";
  const payload = { course_id: courseId, title: lesson.title, slug: lesson.slug, module_key: lesson.moduleKey, description: lesson.description || null, access_level: lesson.accessLevel as (typeof ACCESS_LEVELS)[number], video_provider: lesson.videoProvider, video_external_id: playbackId || null, video_status: lesson.videoProvider === "html5" ? (playbackId ? "ready" : "empty") : current?.video_status ?? "empty", material_url: lesson.materialUrl || null, sort_order: lesson.sortOrder, publication_state: publicationState, is_published: publicationState === "live" };
  const expectedTime=value(formData,"expectedTime",64);
  if(lesson.lessonId&&!expectedTime)return "stale";
  const result = lesson.lessonId
    ? await (admin as unknown as { from: (table: string) => any }).from("course_lessons").update(payload).eq("id", lesson.lessonId).eq("course_id", courseId).eq("updated_at",expectedTime).select("id").maybeSingle()
    : await (admin as unknown as { from: (table: string) => any }).from("course_lessons").insert(payload).select("id").single();
  if (result.error) {
    console.error("[admin-course] Lesson mutation failed", { operation: lesson.lessonId ? "update" : "insert", code: result.error.code });
    return "儲存失敗，內容仍在本頁，請稍後重試。";
  }
  if(!result.data)return "stale";
  revalidatePath("/dashboard/course");

  revalidatePath("/learn");

  const savedLessonId = lesson.lessonId || (result.data as { id?: string } | null)?.id;
  return savedLessonId ? `/admin/course?edit=${encodeURIComponent(savedLessonId)}&message=${formData.get("isPublished")==="on"?"published":"saved"}` : "/admin/course?message=saved";
}

export async function unpublishCourseLesson(formData: FormData) {
  const { admin } = await requireAdminContext("/admin/course");
  const lessonId = value(formData, "lessonId", 80);
  const { data: lesson } = await admin.from("course_lessons").select("id,is_published").eq("id", lessonId).maybeSingle();
  if (!lesson || !lesson.is_published) return `/admin/course?edit=${encodeURIComponent(lessonId)}&message=invalid`;
  const { error, data:changed } = await admin.from("course_lessons").update({ is_published: false }).eq("id", lessonId).eq("updated_at",value(formData,"expectedTime",64)).select("id").maybeSingle();
  if(!error&&!changed)return "/admin/course?message=stale";
  revalidatePath("/dashboard/course");
  if (error) return `/admin/course?edit=${encodeURIComponent(lessonId)}&message=save-failed`;
  revalidatePath("/admin/course");
  revalidatePath("/learn");
  return `/admin/course?edit=${encodeURIComponent(lessonId)}&message=unpublished`;
}

export async function pauseCourseLesson(formData: FormData) {
  const { admin } = await requireAdminContext("/admin/course");
  const lessonId = value(formData, "lessonId", 80);
  const pauseReason = value(formData, "pauseReason", 80);
  const { data: lesson } = await (admin as any).from("course_lessons").select("id,publication_state").eq("id", lessonId).maybeSingle();
  if (!lesson || lesson.publication_state !== "live") return `/admin/course?edit=${encodeURIComponent(lessonId)}&message=save-failed`;
  const { error, data:changed } = await (admin as any).from("course_lessons").update({ publication_state: "paused", pause_reason: pauseReason || null, paused_at: new Date().toISOString() }).eq("id", lessonId).eq("updated_at",value(formData,"expectedTime",64)).select("id").maybeSingle();
  if(!error&&!changed)return "/admin/course?message=stale";
  revalidatePath("/dashboard/course");
  if (error) return `/admin/course?edit=${encodeURIComponent(lessonId)}&message=save-failed`;
  revalidatePath("/admin/course");
  revalidatePath("/learn");
  return `/admin/course?edit=${encodeURIComponent(lessonId)}&message=paused`;
}

export async function resumeCourseLesson(formData: FormData) {
  const { admin } = await requireAdminContext("/admin/course");
  const lessonId = value(formData, "lessonId", 80);
  const { data: lesson } = await (admin as any).from("course_lessons").select("id,publication_state,video_status,video_external_id,handout_id").eq("id", lessonId).maybeSingle();
  if (!lesson || lesson.publication_state !== "paused" || lesson.video_status!=="ready" || !lesson.video_external_id) return `/admin/course?edit=${encodeURIComponent(lessonId)}&message=save-failed`;
  if(lesson.handout_id&&!(await verifiedHandout(admin as SupabaseClient,lessonId,lesson.handout_id)))return "/admin/course?message=missing-pdf";
  const { error, data:changed } = await (admin as any).from("course_lessons").update({ publication_state: "live", pause_reason: null }).eq("id", lessonId).eq("updated_at",value(formData,"expectedTime",64)).select("id").maybeSingle();
  if(!error&&!changed)return "/admin/course?message=stale";
  revalidatePath("/dashboard/course");
  if (error) return `/admin/course?edit=${encodeURIComponent(lessonId)}&message=save-failed`;
  revalidatePath("/admin/course");
  revalidatePath("/learn");
  return `/admin/course?edit=${encodeURIComponent(lessonId)}&message=resumed`;
}

export async function archiveCourseLesson(formData: FormData) {
  const { admin } = await requireAdminContext("/admin/course");
  const lessonId = value(formData, "lessonId", 80);
  const { data: lesson } = await (admin as any).from("course_lessons").select("id,publication_state").eq("id", lessonId).maybeSingle();
  if (!lesson || lesson.publication_state === "draft" || lesson.publication_state === "archived") return `/admin/course?edit=${encodeURIComponent(lessonId)}&message=save-failed`;
  const { error, data:changed } = await (admin as any).from("course_lessons").update({ publication_state: "archived", archived_at: new Date().toISOString() }).eq("id", lessonId).eq("updated_at",value(formData,"expectedTime",64)).select("id").maybeSingle();
  if(!error&&!changed)return "/admin/course?message=stale";
  revalidatePath("/dashboard/course");
  if (error) return `/admin/course?edit=${encodeURIComponent(lessonId)}&message=save-failed`;
  revalidatePath("/admin/course");
  revalidatePath("/learn");
  return `/admin/course?edit=${encodeURIComponent(lessonId)}&message=archived`;
}

export async function restoreArchivedCourseLesson(formData: FormData) {
  const { admin } = await requireAdminContext("/admin/course");
  const lessonId = value(formData, "lessonId", 80);
  const { data: lesson } = await (admin as any).from("course_lessons").select("id,publication_state").eq("id", lessonId).maybeSingle();
  if (!lesson || lesson.publication_state !== "archived") return `/admin/course?edit=${encodeURIComponent(lessonId)}&message=save-failed`;
  const { error, data:changed } = await (admin as any).from("course_lessons").update({ publication_state: "paused", archived_at: null, pause_reason: "從封存恢復，等待人工確認" }).eq("id", lessonId).eq("updated_at",value(formData,"expectedTime",64)).select("id").maybeSingle();
  if(!error&&!changed)return "/admin/course?message=stale";
  revalidatePath("/dashboard/course");
  if (error) return `/admin/course?edit=${encodeURIComponent(lessonId)}&message=save-failed`;
  revalidatePath("/admin/course");
  revalidatePath("/learn");
  return `/admin/course?edit=${encodeURIComponent(lessonId)}&message=restored`;
}

export async function answerCourseQuestion(formData: FormData) {
  const { admin } = await requireAdminContext("/admin/course");
  const questionId = value(formData, "questionId", 80);
  const answer = value(formData, "answer", 4000);
  if (!questionId || !answer) redirect("/admin/course?view=questions&message=save-failed");
  const { error } = await (admin as any).from("course_questions").update({ admin_answer: answer, status: "answered", answered_at: new Date().toISOString() }).eq("id", questionId);
  if (error) redirect("/admin/course?view=questions&message=save-failed");
  revalidatePath("/admin/course");
  redirect("/admin/course?view=questions&message=answered");
}

export async function resolveCourseQuestion(formData: FormData) {
  const { admin } = await requireAdminContext("/admin/course");
  const questionId = value(formData, "questionId", 80);
  if (!questionId) redirect("/admin/course?view=questions&message=save-failed");
  const { error } = await (admin as any).from("course_questions").update({ status: "resolved" }).eq("id", questionId);
  if (error) redirect("/admin/course?view=questions&message=save-failed");
  revalidatePath("/admin/course");
  redirect("/admin/course?view=questions&message=resolved");
}

export async function removeCourseLessonVideo(formData: FormData) {
  const { admin } = await requireAdminContext("/admin/course");
  const lessonId = value(formData, "lessonId", 80);
  const { data: lesson } = await admin.from("course_lessons").select("id,is_published,video_asset_id,video_upload_id,video_external_id").eq("id", lessonId).maybeSingle();
  if (!lesson) return "/admin/course?message=invalid";
  if (lesson.is_published && formData.get("confirmPublishedRemove") !== "on") return `/admin/course?edit=${encodeURIComponent(lessonId)}&message=remove-confirmation`;
  const {error,data:changed}=await (admin as any).from('course_lessons').update({publication_state:'draft',is_published: false,video_external_id: null,video_asset_id: null,video_upload_id:null,video_status:'empty'}).eq('id',lessonId).eq('updated_at',value(formData,'expectedTime',64)).select('id').maybeSingle();
  if(!error&&!changed)return '/admin/course?message=stale';
  revalidatePath('/dashboard/course');
  if(error)return '/admin/course?message=save-failed';
  revalidatePath('/learn');
  return '/admin/course?message=removed';
}

export async function deleteDraftCourseLesson(formData: FormData) {
  const { admin } = await requireAdminContext("/admin/course");
  const lessonId = value(formData, "lessonId", 80);
  const { data: lesson } = await admin.from("course_lessons").select("id,is_published,video_asset_id,video_upload_id,video_status").eq("id", lessonId).maybeSingle();
  if (!lesson || lesson.is_published || formData.get("confirmDelete") !== "on") return `/admin/course?edit=${encodeURIComponent(lessonId)}&message=delete-blocked`;
  const { count, error: progressError } = await admin.from("course_progress").select("id", { count: "exact", head: true }).eq("lesson_id", lessonId);
  if (progressError || (count ?? 0) > 0) return `/admin/course?edit=${encodeURIComponent(lessonId)}&message=delete-has-history`;
  if (lesson.video_upload_id && !lesson.video_asset_id && lesson.video_status !== "empty") return `/admin/course?edit=${encodeURIComponent(lessonId)}&message=delete-processing`;
  if(lesson.video_asset_id||lesson.video_upload_id)return '/admin/course?message=delete-has-history';
  const {error,data}=await (admin as any).from('course_lessons').delete().eq('id',lessonId).eq('updated_at',value(formData,'expectedTime',64)).eq('publication_state','draft').eq('video_status','empty').select('id');
  if(error||!data?.length)return '/admin/course?message=delete-has-history';
  return '/admin/course?message=deleted';
}

export async function reorderCourse(cid:string,expected:string[],desired:string[],prior:string[],modules:string[]){
 const {admin}=await requireAdminContext('/admin/course');
 const {error}=await (admin as any).rpc('order_course',{cid,expected,desired,prior,modules});
 if(!error){revalidatePath('/admin/course');revalidatePath('/dashboard/course');revalidatePath('/learn');}
 return !error;
}
