import MeetingSandbox from "./MeetingSandbox";
import { MeetingCenter } from "@/components/meetings/MeetingCenter";
import { loadStudentMeetings } from "@/lib/meetings/meeting-data";

export default async function StudentMeetingsPage() {
  const { context, meetings, actions, failed, tasksFailed } = await loadStudentMeetings();
  if (context.profile.role !== "student") return <MeetingSandbox />;
  if(failed) return <p role="alert">讀取會議失敗，請<a href="/dashboard/meetings" className="underline">重新載入</a>。</p>;
  return <>{tasksFailed&&<p role="alert">會議待辦暫時無法載入，請<a href="/dashboard/meetings" className="underline">重新整理</a>後再編輯待辦。</p>}<MeetingCenter tasksFailed={tasksFailed} meetings={meetings} actions={actions} userId={context.user.id} mode="none" studentView /></>;
}
