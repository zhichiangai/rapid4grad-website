import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  analyzeMeetingTranscript,
  transcribeMeetingAudio,
} from "@/lib/meeting-intelligence/groq";
import {
  isMeetingIntelligenceAnalysis,
  trimAnalysis,
} from "@/lib/meeting-intelligence/meeting-intelligence-domain";
import { createV2AdminClient } from "@/lib/supabase/server";

const AUDIO_BUCKET = "meeting-audio";
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

const AUDIO_TYPES = new Set([
  "audio/mpeg",
  "audio/mp4",
  "audio/x-m4a",
  "audio/wav",
  "audio/x-wav",
  "audio/webm",
  "audio/ogg",
]);

type AnyClient = SupabaseClient;

export function isSupportedMeetingAudio(mimeType: string, sizeBytes: number) {
  return (
    AUDIO_TYPES.has(mimeType) && sizeBytes > 0 && sizeBytes <= MAX_UPLOAD_BYTES
  );
}

export function meetingAudioError(sizeBytes: number) {
  if (sizeBytes > MAX_UPLOAD_BYTES)
    return "錄音檔超過 25 MB，請壓縮、切段或改貼上逐字稿。";

  return "目前不支援這種錄音格式，請使用 MP3、M4A、WAV、WEBM 或逐字稿。";
}

export async function assertStudentMeeting(
  supabase: AnyClient,
  userId: string,
  meetingId: string,
) {
  const { data, error } = await supabase
    .from("meetings")
    .select("id,lab_id,student_user_id,meeting_at,summary,created_by,status")
    .eq("id", meetingId)
    .eq("student_user_id", userId)
    .maybeSingle();
  if (error || !data) throw new Error("MEETING_NOT_AVAILABLE");
  if (data.created_by !== userId) throw new Error("MEETING_NOT_AVAILABLE");
  return data as {
    id: string;
    lab_id: string | null;
    student_user_id: string;
    meeting_at: string;
    summary: string | null;
    created_by: string;
    status: string;
  };
}

export async function createMeetingUploadUrl(input: {
  supabase: AnyClient;
  userId: string;
  meetingId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
}) {
  await assertStudentMeeting(input.supabase, input.userId, input.meetingId);
  if (!isSupportedMeetingAudio(input.mimeType, input.sizeBytes))
    throw new Error(meetingAudioError(input.sizeBytes));
  if(!process.env.GROQ_API_KEY)throw Error("尚未開放錄音轉文字，請先匯入 TXT 或 Word。");
  meetingLimits("minutes");
  const extension =
    input.filename
      .split(".")
      .pop()
      ?.toLowerCase()
      .replace(/[^a-z0-9]/g, "") || "webm";
  const path = `${input.userId}/${input.meetingId}/${crypto.randomUUID()}.${extension}`;
  const { data: recording, error: insertError } = await input.supabase
    .from("meeting_recordings")
    .insert({
      meeting_id: input.meetingId,
      student_user_id: input.userId,
      source_type: "upload",
      storage_path: path,
      original_filename: input.filename.slice(0, 240),
      mime_type: input.mimeType,
      size_bytes: input.sizeBytes,
      status: "uploading",
    })
    .select("id")
    .single();
  if (insertError || !recording)
    throw new Error("MEETING_RECORDING_CREATE_FAILED");
  const admin = createV2AdminClient();
  const { data: signed, error: signedError } = await admin.storage
    .from(AUDIO_BUCKET)
    .createSignedUploadUrl(path);
  if (signedError || !signed) {
    await input.supabase
      .from("meeting_recordings")
      .delete()
      .eq("id", recording.id);
    throw new Error("MEETING_RECORDING_UPLOAD_URL_FAILED");
  }
  return { recordingId: recording.id as string, path, token: signed.token };
}

export async function createTranscriptRecording(input: {
  supabase: AnyClient;
  userId: string;
  meetingId: string;
  transcript: string;
}) {
  const meeting = await assertStudentMeeting(
    input.supabase,
    input.userId,
    input.meetingId,
  );
  const transcript = input.transcript.trim();
  if (transcript.length > 60000) throw new Error("逐字稿超過六萬字，請分段。");
  if (transcript.length < 20) throw new Error("MEETING_TRANSCRIPT_TOO_SHORT");
  const { data: recording, error } = await input.supabase
    .from("meeting_recordings")
    .insert({
      meeting_id: meeting.id,
      student_user_id: input.userId,
      source_type: "transcript",
      original_filename: null,
      mime_type: "text/plain",
      size_bytes: new TextEncoder().encode(transcript).byteLength,
      status: "ready",
    })
    .select("id")
    .single();
  if (error || !recording) throw new Error("MEETING_RECORDING_CREATE_FAILED");
  const { data: intelligence, error: intelligenceError } = await input.supabase
    .from("meeting_intelligence")
    .insert({
      meeting_id: meeting.id,
      recording_id: recording.id,
      student_user_id: input.userId,
      transcript_text: transcript,
      status: "draft",
    })
    .select("id")
    .single();
  if (intelligenceError || !intelligence)
    throw new Error("MEETING_INTELLIGENCE_CREATE_FAILED");
  return {
    recordingId: recording.id as string,
    intelligenceId: intelligence.id as string,
  };
}

function meetingLimits(kind:"analysis"|"minutes"){
  const free = Number(process.env["MEETING_FREE_" + kind.toUpperCase()]);
  const paid = Number(process.env["MEETING_PAID_" + kind.toUpperCase()]);
  if (
    !Number.isSafeInteger(free) ||
    !Number.isSafeInteger(paid) ||
    free <= 0 ||
    paid <= free
  )
    throw Error("本月額度尚未開放，可先儲存文字。");
  return {free,paid};
}

async function metered<T>(
  user: string,
  kind: "analysis" | "minutes",
  units: number,
  job: () => Promise<T>,
) {
  const admin = createV2AdminClient() as unknown as AnyClient;
  const {free,paid}=meetingLimits(kind);
  const { data: ticket, error } = await admin.rpc("reserve_meeting", {
    u: user,
    k: kind,
    n: units,
    free_limit: free,
    paid_limit: paid,
  });
  if (error || !ticket)
    throw Error(
      error ? "暫時無法確認額度" : "本月剩餘額度不足，可先儲存文字。",
    );
  try {
    const value = await job();
    await admin
      .from("meeting_meter")
      .update({ settled: true })
      .eq("ticket", ticket)
      .throwOnError();
    return value;
  } catch (e) {
    await admin
      .from("meeting_meter")
      .delete()
      .eq("ticket", ticket)
      .eq("settled", false);
    throw e;
  }
}
export async function analyzeDraft(
  supabase: AnyClient,
  user: string,
  meetingId: string,
  transcript: string,
  id: string,
) {
  const meeting = await assertStudentMeeting(supabase, user, meetingId);
  return metered(user, "analysis", 1, async () => {
    const result = await analyzeMeetingTranscript({
      transcript,
      meetingContext: { meetingAt: meeting.meeting_at },
      priorAdvisorSignals: [],
    });
    const analysis = trimAnalysis(result.analysis);
    await supabase
      .from("meeting_intelligence")
      .update({ analysis })
      .eq("id", id)
      .eq("student_user_id", user)
      .eq("status", "draft")
      .select("id")
      .single()
      .throwOnError();
    return analysis;
  });
}
export async function processMeetingRecording(input: {
  supabase: AnyClient;
  userId: string;
  recordingId: string;
}) {
  const { supabase, userId, recordingId } = input;
  const { data: r } = await supabase
    .from("meeting_recordings")
    .update({ status: "transcribing" })
    .eq("id", recordingId)
    .eq("student_user_id", userId)
    .eq("status", "uploading")
    .select("*")
    .single();
  if (
    !r ||
    !r.storage_path?.startsWith(userId + "/" + r.meeting_id + "/") ||
    !/^[a-f0-9-]+\.[a-z0-9]+$/.test(r.storage_path.split("/")[2]) ||
    r.storage_path.split("/").length !== 3
  )
    return { success: false, message: "無法讀取錄音" };
  const bucket = createV2AdminClient().storage.from(AUDIO_BUCKET);
  let status = "failed";
  try {
    await assertStudentMeeting(supabase, userId, r.meeting_id);
    const { data } = await bucket.download(r.storage_path);
    if (!data || !isSupportedMeetingAudio(r.mime_type, data.size))
      throw Error("audio");
    const bytes = await data.arrayBuffer();
    const { parseBuffer } = await import("music-metadata");
    const duration = (
      await parseBuffer(new Uint8Array(bytes), r.mime_type, {
        duration: true,
        skipCovers: true,
      })
    ).format.duration;
    if (!duration || !Number.isFinite(duration) || duration <= 0)
      return { success: false, message: "無法判讀長度，請轉存 WAV 或 MP3。" };
    const result = await metered(
      userId,
      "minutes",
      Math.ceil(duration / 60),
      async () => {
        const transcript = await transcribeMeetingAudio(
          new File([bytes], r.original_filename || "meeting.webm", {
            type: r.mime_type,
          }),
          undefined,
          true,
        );
        if (!transcript || transcript.length > 60000) throw Error("length");
        const { data: d } = await supabase
          .from("meeting_intelligence")
          .insert({
            meeting_id: r.meeting_id,
            recording_id: r.id,
            student_user_id: userId,
            transcript_text: transcript,
            status: "draft",
          })
          .select("id")
          .single()
          .throwOnError();
        return { success: true, transcript, intelligenceId: d!.id };
      },
    );
    status = "ready";
    return result;
  } catch (e) {
    return {
      success: false,
      message:
        e instanceof Error && e.message.includes("額度")
          ? e.message
          : "轉錄失敗，請分段或改用文字。",
    };
  } finally {
    const removed = await bucket.remove([r.storage_path]);
    await supabase
      .from("meeting_recordings")
      .update({
        status,
        ...(!removed.error
          ? {
              storage_path: null,
              raw_audio_deleted_at: new Date().toISOString(),
            }
          : {}),
      })
      .eq("id", r.id);
  }
}

export function parseAnalysis(value: unknown) {
  return isMeetingIntelligenceAnalysis(value) ? trimAnalysis(value) : null;
}
