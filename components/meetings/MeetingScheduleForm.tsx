"use client";

import {MeetingTime} from "./MeetingTime";
import { useActionState, useState } from "react";
import { createMeeting, type MeetingActionState } from "@/app/dashboard/meetings/actions";

type Props = {
  projects?: Array<{id:string;title:string}>;
  disabled:boolean;
  studentMode?:boolean;
  labMode?: "functional" | "read_only" | "none";
  students?:unknown[];
  labId?:string;
};
const initialState: MeetingActionState = { status:"idle", message:"" };
const field="mt-2 block w-full rounded-xl border border-white/15 bg-slate-950 p-3 text-white";

export function MeetingScheduleForm(props:Props) {
  const [past,setPast]=useState(false);
  return <>
    <div className="mb-5 flex flex-wrap items-center gap-2 text-sm">
      {["安排下次 Meeting","補登會議紀錄"].map((label,i)=>
        <button key={label} type="button" aria-pressed={past===Boolean(i)}
          className="rounded-xl px-4 py-3 text-slate-300 aria-pressed:bg-cyan-300 aria-pressed:text-slate-950"
          onClick={()=>setPast(Boolean(i))}>{label}</button>)}
      <a href="#meeting-history" className="ml-auto py-2 text-cyan-200">查看歷史紀錄 ↓</a>
    </div>
    <Editor key={String(past)} {...props} past={past}/>
  </>;
}
function Editor({past,disabled,projects}:Props & {past:boolean}) {

  const [summary,setSummary]=useState("");
  const [decisions,setDecisions]=useState("");
  const [project,setProject]=useState("");

  const [version,setVersion]=useState(0);
  const [state,dispatch,pending]=useActionState(async(prev:MeetingActionState,form:FormData)=>{
    const result=await createMeeting(prev,form);
    if(result.status==="success"){
      setSummary(""); setDecisions(""); setVersion(v=>v+1);
    }
    return result;
  },initialState);

  return <form className="space-y-5" action={dispatch}>
    <input type="hidden" name="meeting_context" value="personal"/>
    <input type="hidden" name="mode" value={past?"past":"future"}/>
    <fieldset disabled={pending||disabled} className="min-w-0 space-y-4 text-sm">
      <MeetingTime key={version} past={past}/>
      {!!projects?.length && <label className="block">研究專案
        <select className={field} name="study_project" value={project} onChange={e=>setProject(e.target.value)}>
          <option value="">不指定專案</option>
          {projects.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}
        </select>
      </label>}
      <label className="block">{past?"討論摘要（第一行作為主題）":"討論主題（選填）"}
        <textarea name="summary" required={past} rows={past?3:1} maxLength={past?3000:160}
          value={summary} onChange={e=>setSummary(e.target.value)} className={field}/>
      </label>
      {past&&<label className="block">決定與下一步（選填）<textarea name="decisions" rows={2} maxLength={3000}
        value={decisions} onChange={e=>setDecisions(e.target.value)} className={field}/></label>}
      <button type="submit" className="w-full rounded-xl bg-blue-600 p-3 font-semibold text-white disabled:opacity-60">
        {pending?"儲存中…":past?"儲存會議紀錄":"安排 Meeting"}
      </button>
    </fieldset>
    {state.message&&<p role={state.status==="error"?"alert":"status"} className={state.status==="error"?"text-red-200":"text-emerald-200"}>{state.message}</p>}
  </form>;
}
