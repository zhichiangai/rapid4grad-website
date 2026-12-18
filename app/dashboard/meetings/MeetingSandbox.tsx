'use client';
import {useState} from 'react';
import {useStudentWorkspaceCapabilities} from "@/components/workspace/StudentWorkspaceCapabilitiesContext";
import {demoChange} from "@/lib/admin/workspace-demo";
export default function MeetingSandbox(){
 const [date,setDate]=useState('');
 const {demo,setDemo}=useStudentWorkspaceCapabilities();
 if(!demo||!setDemo)return null;
 function update(op:string,item:object){setDemo?.(prev=>demoChange(prev,op,item))}
 const rows=demo.meetings;
 const cls='rounded-xl border border-white/20 bg-slate-900 p-3';
 return <section className="mx-auto max-w-3xl space-y-5 p-6 text-white">
 <h1 className="text-3xl font-bold">Meeting</h1>
 <p className="text-cyan-200">管理員體驗 · 與專案共用範例資料，重新整理即清除，不會寄送提醒。</p>
 <form className="flex flex-wrap items-end gap-3" onSubmit={e=>{e.preventDefault();update('meeting',{meeting_at:date+':00+08:00'});setDate('')}}>
 <label>會議時間（台北） {date && new Date(date.slice(0,10)+'T12:00:00Z').toLocaleDateString('zh-TW',{weekday:'long',timeZone:'Asia/Taipei'})}
 <input required className={cls+' block [color-scheme:dark]'} type="datetime-local" value={date} onChange={e=>setDate(e.target.value)}/></label>
 <button className="rounded-xl bg-cyan-300 p-3 text-slate-950">安排會議</button></form>
 {rows.map(r=><article key={r.id} className={cls}><strong>{r.meeting_at?new Date(r.meeting_at).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',dateStyle:'full',timeStyle:'short'}):'範例會議'}</strong>
 <textarea aria-label="會議紀錄" placeholder="記錄決定和下一步" className={cls+' block w-full my-3'} value={r.summary} onChange={e=>update('meeting',{id:r.id,summary:e.target.value})}/>
 <button onClick={()=>update('delete_meeting',{id:r.id})}>移除範例</button></article>)}</section>
}
