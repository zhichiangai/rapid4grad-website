import { NextResponse } from "next/server";
import { getActiveApiUser } from "@/lib/auth/authorization";
import { createTranscriptRecording, analyzeDraft } from "@/lib/meeting-intelligence/server";

export async function POST(request: Request) {
  const auth = await getActiveApiUser();
  if ("response" in auth) return auth.response;
  if (auth.context.profile.role !== "student") return NextResponse.json({ success: false, error: "STUDENT_ONLY" }, { status: 403 });
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body.meetingId !== "string" || typeof body.transcript !== "string") return NextResponse.json({ success: false, error: "INVALID_TRANSCRIPT_REQUEST" }, { status: 400 });

  if(body.analyze===true && body.confirmed!==true)return NextResponse.json({success:false,error:"請先確認逐字稿"},{status:400});
  try {
    const client=auth.context.supabase as never;
    const created=await createTranscriptRecording({supabase:client,userId:auth.context.user.id,meetingId:body.meetingId,transcript:body.transcript});
    if(body.analyze!==true)return NextResponse.json({success:true,...created});
    try{
      const analysis=await analyzeDraft(client,auth.context.user.id,body.meetingId,body.transcript.trim(),created.intelligenceId);
      return NextResponse.json({success:true,...created,analysis});
    }catch(e){
      return NextResponse.json({success:false,...created,message:"文字已儲存。"+(e instanceof Error&&e.message.includes("額度")?e.message:"分析失敗，請稍後再試。")},{status:409});
    }
  }catch{return NextResponse.json({success:false,error:"請確認逐字稿為 20 至 60,000 字，或稍後再試。"},{status:400})}
}
