/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { createV2AdminClient } from "@/lib/supabase/server";
import { createMuxClient } from "@/lib/course/mux-server";

type MuxEvent = {
  type?: string;
  object?: { id?: unknown };
  data?: { duration?:number; id?: unknown; asset_id?: unknown; upload_id?: unknown; meta?: { external_id?: unknown }; playback_ids?: Array<{ id?: unknown; policy?: unknown }> };
};

function stringValue(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export async function POST(request: NextRequest) {
  const body = await request.text();
  let event: MuxEvent;
  try {
    event = (await createMuxClient().webhooks.unwrap(body, Object.fromEntries(request.headers.entries()))) as MuxEvent;
  } catch {
    return NextResponse.json({ success: false, error: "Invalid webhook signature." }, { status: 401 });
  }
  const admin = createV2AdminClient();
  const type = stringValue(event.type);
  const uploadId = stringValue(event.object?.id) ?? stringValue(event.data?.upload_id);
  if (!type) return NextResponse.json({ success: true });
  const versions = () => (admin as any).from("course_video_versions");
  if(type==="video.upload.asset_created" && uploadId && event.data?.asset_id){
    const {error}=await versions().update({mux_asset_id:event.data.asset_id}).eq("mux_upload_id",uploadId).eq("status","processing");
    if(error)return NextResponse.json({success:false},{status:503});
  }
  if(type==="video.asset.ready" || type==="video.asset.errored"){
    const asset=stringValue(event.data?.id) ?? stringValue(event.object?.id);
    const playback=stringValue(event.data?.playback_ids?.find(p=>p.policy==="signed")?.id);
    const upload=stringValue(event.data?.upload_id);
    if(!asset)return NextResponse.json({success:true});
    const patch=type==="video.asset.ready" && playback ? {status:"ready",duration_seconds:typeof event.data?.duration==="number"?Math.round(event.data.duration):null,playback_id:playback,mux_asset_id:asset} : {status:"errored",mux_asset_id:asset};
    const q=versions().update(patch).eq("status","processing");
    const {error}=await (upload?q.eq("mux_upload_id",upload):q.eq("mux_asset_id",asset));
    if(error)return NextResponse.json({success:false},{status:503});
  }
  return NextResponse.json({success:true});
}
