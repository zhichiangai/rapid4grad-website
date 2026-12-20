import {createV2Client} from "@/lib/supabase/server";
import {groupLessons} from "@/lib/course/module-order";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CourseLearningExperience } from "@/components/course/CourseLearningExperience";
import { requireStudentWorkspace } from "@/lib/auth/authorization";
import Link from "next/link";

function safeMaterialUrl(value: string | null) {
  if (!value) return null;
  if (value.startsWith("/") && !value.startsWith("//")) return value;

  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

async function publishedCatalog() {
  // Request cookies and RLS only. Never resolve playback data on navigation.
  const client=await createV2Client();
  return client
    .from("courses")
    .select("id,title,description")
    .eq("slug", "rapid4grad-core")
    .eq("is_published", true)
    .maybeSingle();

}

export default async function LearnPage() {
  const [{supabase,user},{data:course,error:courseError}] = await Promise.all([
    requireStudentWorkspace("/dashboard/course"), publishedCatalog(),
  ]);
  if (courseError) {
    console.error("Course catalog query failed", { code: courseError.code });
  }

  const { data: lessonRows, error: lessonError } = course
    ? await (supabase as SupabaseClient)
        .from("course_lessons")
        .select(
          "id,slug,module_key,title,description,access_level,material_url,handout_id,sort_order",
        )
        .eq("course_id", course.id)
        .eq("is_published", true)
        .order("sort_order", { ascending: true })
    : { data: [], error: null };

  if (lessonError) {
    console.error("Course lesson catalog query failed", {
      code: lessonError.code,
    });
  }

  if (courseError || lessonError) return <main role="alert" className="mx-auto max-w-xl p-8">
    課程清單暫時無法讀取。<a href="/dashboard/course" className="text-cyan-200 underline">重新載入</a>
  </main>;
  if (!lessonRows?.length) return <main className="mx-auto max-w-3xl px-6 py-10 sm:py-16">
    <p className="text-sm font-medium tracking-wider text-cyan-300">我的課程　／　V2 即將推出</p>
    <h1 className="mt-5 text-3xl font-bold leading-tight sm:text-4xl">下次 Meeting，說清楚你的研究缺口</h1>
    <p className="mt-5 leading-7 text-slate-300">帶一篇你正在讀的論文，練習從研究限制找出能驗證的問題，再整理成一張能和指導老師討論的圖。</p>
    <ol className="my-8 divide-y divide-white/10 border-y border-white/10">
      {["讀懂文獻，寫出一個可驗證的研究問題","用一張圖交代假設、比較方式與限制","逐句核對 AI 引用，找出缺少證據的推論"].map((item,i)=>
        <li key={item} className="flex gap-4 py-4"><span className="text-cyan-300">0{i+1}</span>{item}</li>)}
    </ol>
    <div className="flex flex-wrap items-center gap-5">
      <Link className="rounded-xl bg-cyan-300 px-5 py-3 font-semibold text-slate-950" href="/course">查看課程與候補資訊 →</Link>
      <Link href="/dashboard/guide/resources" className="text-cyan-200">先讀免費教材 →</Link>
    </div>
    <p className="mt-5 text-sm leading-6 text-slate-400">{course ? "此帳號目前沒有可觀看單元。若已購課，請確認登入的帳號。" : "課程尚未開放，加入候補只會收到開課通知，不會扣款。"}</p>
  </main>;

  const lessonIds = lessonRows?.map((lesson) => lesson.id) ?? [];
  const { data: progressRows } =
    user && lessonIds.length > 0
      ? await (supabase as SupabaseClient)
          .from("course_progress")
          .select("lesson_id,status,progress_seconds,resume_choice,release_key")
          .eq("user_id", user.id)
          .in("lesson_id", lessonIds)
      : { data: [] };

  const progressByLesson = new Map(
    progressRows?.map((progress) => [progress.lesson_id, progress]) ?? [],
  );
  const lessons =
    groupLessons(lessonRows??[]).map((lesson) => {
      const progress = progressByLesson.get(lesson.id);
      return {
        id: lesson.id,
        slug: lesson.slug,
        moduleKey: lesson.module_key,
        title: lesson.title,
        description: lesson.description,
        accessLevel: lesson.access_level === "public_preview" ? "public_preview" as const : "full_course" as const,
        materialUrl: lesson.handout_id ? "/api/course/handout?lesson="+lesson.id : safeMaterialUrl(lesson.material_url),
        sortOrder: lesson.sort_order,
        progress: progress
          ? {
              status: progress.status,
              resumeChoice:progress.resume_choice,releaseKey:progress.release_key,
              progressSeconds: progress.progress_seconds,
            }
          : null,
      };
    }) ?? [];

  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top_left,rgba(14,165,233,0.2),transparent_34rem),linear-gradient(180deg,#020617_0%,#0f172a_100%)] px-4 py-10 text-white">
      <div className="mx-auto w-full max-w-7xl">
        <CourseLearningExperience
          course={{
            title: course?.title ?? "RAPID4GRAD 課程中心",
            description: course?.description ?? null,
          }}
          lessons={lessons}
          isAuthenticated={Boolean(user)}
        />
      </div>
    </main>
  );
}
