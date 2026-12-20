import MeetingSandbox from "./MeetingSandbox";
import { MeetingCenter } from "@/components/meetings/MeetingCenter";
import { loadStudentMeetings } from "@/lib/meetings/meeting-data";

import { Suspense } from "react";

export default function StudentMeetingsPage() {
  return <Suspense fallback={<div role="status" className="mx-auto max-w-5xl p-6">
    <p>正在讀取 Meeting…</p>
    <div aria-hidden className="mt-6 h-48 rounded-2xl bg-white/5 motion-safe:animate-pulse" />
  </div>}><MeetingContent /></Suspense>;
}

async function MeetingContent() {
  const { context, meetings, projects, actions, failed, tasksFailed } = await loadStudentMeetings();
  if (context.profile.role !== "student") return <MeetingSandbox />;
  if(failed) return <p role="alert">讀取會議失敗，請<a href="/dashboard/meetings" className="underline">重新載入</a>。</p>;
  return <>{tasksFailed&&<p role="alert">會議待辦暫時無法載入，請<a href="/dashboard/meetings" className="underline">重新整理</a>後再編輯待辦。</p>}<MeetingCenter projects={projects} tasksFailed={tasksFailed} meetings={meetings} actions={actions} userId={context.user.id} mode="none" studentView /></>;
}
