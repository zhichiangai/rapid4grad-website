"use client";

import Link from "next/link";
import {useStudentWorkspaceCapabilities} from "@/components/workspace/StudentWorkspaceCapabilitiesContext";
import { useEffect, useMemo, useState } from "react";
import type { MeetingMode, MeetingRecord } from "@/lib/meetings/meeting-domain";
import { meetingGroups } from "@/lib/meetings/meeting-domain";
import { MeetingCard } from "@/components/meetings/MeetingCard";
import { MeetingScheduleForm } from "@/components/meetings/MeetingScheduleForm";
import { formatTaipeiMeetingDateTime } from "@/lib/meetings/meeting-time";
import type { MeetingActionRecord } from "@/lib/meeting-actions/action-domain";
import { MeetingActionList } from "@/components/meeting-actions/MeetingActionList";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="space-y-4"><h2 className="text-2xl font-semibold text-white">{title}</h2>{children}</section>;
}

function Cards({ meetings, tasksFailed, actions, userId, mode, studentView }: { tasksFailed?:boolean; meetings: MeetingRecord[]; actions: MeetingActionRecord[]; userId: string; mode: MeetingMode; studentView: boolean }) {
  if (!meetings.length) return <div className="rounded-3xl border border-white/[0.03] bg-white/[0.03] p-6 text-sm text-slate-400">目前沒有紀錄。</div>;
  return <div className="space-y-3">{meetings.map((meeting) => {
    const meetingActions = actions.filter((action) => action.meeting_id === meeting.id);
    const studentOwnsMeeting = meeting.student_user_id === userId;
    const canWriteActions = studentView ? studentOwnsMeeting && (!meeting.lab_id || mode === "functional") : mode === "functional";
    return <div key={meeting.id}>
      <MeetingCard meeting={meeting} userId={userId} mode={mode} studentView={studentView} />
      {!tasksFailed && meeting.status === "completed" ? <div className="mt-3 rounded-3xl border border-white/10 bg-white/[0.02] p-5"><MeetingActionList meetingId={meeting.id} actions={meetingActions} userId={userId} canWrite={canWriteActions} studentView={studentView} /></div> : null}
    </div>;
  })}</div>;
}

export function MeetingCenter({ projects, meetings, tasksFailed, actions, userId, mode, labId, students, studentView = false }: { tasksFailed?:boolean; meetings: MeetingRecord[]; actions: MeetingActionRecord[]; userId: string; mode: MeetingMode; projects?: Array<{id:string;title:string}>; labId?: string; labName?: string; students?: Array<{ id: string; name: string; email: string }>; studentView?: boolean }) {
  const {deskCache,projectSnapshot}=useStudentWorkspaceCapabilities();
  // Navigation may reuse a Meeting payload prefetched before a project was restored.
  const [openedAt]=useState(()=>Date.now());
  const recent=projectSnapshot && openedAt-projectSnapshot.at<30000 ? projectSnapshot.projects : null;
  const choices=recent ? recent.filter(p=>!p.archived) : projects;
  // A fresh server snapshot can contain edits, completions or meeting task changes.
  useEffect(()=>{
    const saved=deskCache?.current?.data;
    if(!deskCache || !saved) return;
    const byId=new Map(saved.meetings.map(m=>[m.id,m]));
    if(actions.length || saved.actions.length || tasksFailed || byId.size!==meetings.length || meetings.some(m=>{
      const old=byId.get(m.id);
      return !old || old.status!==m.status || Date.parse(old.meeting_at)!==Date.parse(m.meeting_at)
        || old.project!==(m.study_project??null) || (old.summary??"")!==(m.summary??"");
    })) deskCache.current=null;
  },[deskCache,meetings,actions,tasksFailed]);
  const groups = useMemo(() => {
    if(!recent)return meetingGroups(meetings);
    const titles=new Map(recent.map(p=>[p.id,p.title]));
    return meetingGroups(meetings.map(m=>m.study_project?{...m,projectTitle:titles.get(m.study_project)??m.projectTitle}:m));
  },[meetings,recent]);
  const canWrite = studentView || mode === "functional";
  return <main className="min-h-screen bg-[radial-gradient(circle_at_top,rgba(6,182,212,0.15),transparent 34rem),linear-gradient(180deg,#020617_0%,#0f172a_100%)] px-4 py-10 text-white">
    <div className="mx-auto w-full max-w-6xl space-y-7">
      <Link href="/dashboard" className="text-sm font-semibold text-cyan-200 hover:text-white">← 回工作台</Link>
      <header className="rounded-[2rem] border border-white/10 bg-slate-950/80 p-7">
        <p className="text-xs font-semibold uppercase tracking-[0.28em] text-cyan-200">{studentView ? "RESEARCH MEETINGS" : "RESEARCH SUPERVISION"}</p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight">{studentView ? "研究 Meeting" : "Meeting Center"}</h1>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-400">安排討論時間，整理上次決定與下一步。</p>
        {!studentView && mode === "read_only" ? <p className="mt-4 rounded-2xl border border-amber-300/20 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">目前研究室功能為唯讀模式，無法新增或修改 Meeting 紀錄。</p> : null}
      </header>
      {!studentView?<><section className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-3xl border border-cyan-300/15 bg-cyan-400/[0.06] p-5"><p className="text-xs uppercase tracking-[0.2em] text-cyan-200">下一場 Meeting</p><p className="mt-3 font-semibold">{groups.upcoming[0] ? formatTaipeiMeetingDateTime(groups.upcoming[0].meeting_at) : "尚未安排"}</p></div>
        <div className="rounded-3xl border border-amber-300/15 bg-amber-400/[0.06] p-5"><p className="text-xs uppercase tracking-[0.2em] text-amber-200">待補紀錄</p><p className="mt-3 font-semibold">{groups.pending.length}</p></div>
        <div className="rounded-3xl border border-emerald-300/15 bg-emerald-400/[0.06] p-5"><p className="text-xs uppercase tracking-[0.2em] text-emerald-200">已完成 Meeting</p><p className="mt-3 font-semibold">{meetings.filter((meeting) => meeting.status === "completed").length}</p></div>
      </section>
</>:groups.upcoming.length?<p className="text-cyan-200">下一場 · {formatTaipeiMeetingDateTime(groups.upcoming[0].meeting_at)}</p>:null}
      {labId || studentView ? <section id="schedule-meeting" className="rounded-[2rem] border border-white/10 bg-white/[0.035] p-6"><div><MeetingScheduleForm projects={choices} labId={labId} students={students} disabled={!canWrite} studentMode={studentView} labMode={mode} /></div></section> : null}
      {meetings.length ? <><Section title="即將到來的 Meeting"><Cards tasksFailed={tasksFailed} meetings={groups.upcoming} actions={actions} userId={userId} mode={mode} studentView={studentView} /></Section><Section title="待補 Meeting 紀錄"><Cards tasksFailed={tasksFailed} meetings={groups.pending} actions={actions} userId={userId} mode={mode} studentView={studentView} /></Section><div id="meeting-history" className="scroll-mt-24"><Section title="Meeting 歷史"><Cards tasksFailed={tasksFailed} meetings={groups.history} actions={actions} userId={userId} mode={mode} studentView={studentView} /></Section></div></> : studentView?<p id="meeting-history" className="text-slate-400">還沒有會議紀錄。可先安排下一場，或補登已結束的討論。</p>:<section className="rounded-3xl border border-cyan-300/20 bg-cyan-400/[0.06] p-7"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-200">FIRST MEETING</p><h2 className="mt-3 text-2xl font-semibold">先記下下一場和教授討論的 Meeting。</h2><p className="mt-3 max-w-2xl text-sm leading-7 text-slate-300">建立第一場 Meeting 後，這裡會開始累積你的研究討論紀錄。</p><Link href="#schedule-meeting" className="mt-5 inline-flex rounded-xl bg-cyan-400 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-cyan-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-200/80">安排第一場 Meeting</Link></section>}
    </div>
  </main>;
}