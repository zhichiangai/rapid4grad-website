import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { requireAdminContext } from "@/lib/admin/authorization";

export async function GET(request: Request, { params }: { params: Promise<{ lessonId: string }> }) {
  const { admin } = await requireAdminContext("/admin/course");
  const { lessonId } = await params;
  const uploadId=new URL(request.url).searchParams.get("upload");
  if(!uploadId || uploadId.length>256) return NextResponse.json({success:false},{status:400});
  const { data, error } = await (admin as SupabaseClient).from("course_video_versions").select("status").eq("lesson_id", lessonId).eq("mux_upload_id",uploadId).maybeSingle();
  if (error || !data) return NextResponse.json({ success: false, error: "找不到課程單元。" }, { status: error ? 500 : 404 });
  return NextResponse.json({ success: true, uploadId, status: data.status }, { headers: { "Cache-Control": "no-store" } });
}
