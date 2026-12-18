'use client';
import {courseModules,groupLessons,moveLesson} from '@/lib/course/module-order';
import {useState} from 'react';
import {reorderCourse} from '@/app/admin/course/actions';
type Lesson={id:string;title:string;module_key:string};
export default function OrderLessons({cid,title,items}:{cid:string;title:string;items:Lesson[]}){
 const [list,set]=useState(()=>groupLessons(items));
 const [busy,lock]=useState(false);
 const [msg,tell]=useState('');
 function move(a:number,b:number){
  if(busy||a<0||a>=list.length||b<0||b>=list.length)return;
  set(moveLesson(list,a,b));tell('尚未儲存');
 }
 return <details className="my-3 rounded-xl border border-white/15 p-4">
 <summary className="cursor-pointer">調整單元順序 · {title}</summary>
 <p className="my-3 text-sm text-slate-400">依 RAPID 模組顯示。拖到另一模組會一併變更分類，也可直接選擇模組。儲存後學生只看到已上架單元。</p>
 {list.map((x,i)=><div key={x.id} draggable={!busy} onDragStart={e=>e.dataTransfer.setData('text/plain',x.id)} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();move(list.findIndex(v=>v.id===e.dataTransfer.getData('text/plain')),i)}} className="flex flex-wrap cursor-grab items-center gap-3 border-b border-white/10 py-3">
 <span className="min-w-32 flex-1">{i+1} · {x.title}</span>
 <select className="rounded-lg bg-slate-900 p-2" aria-label={x.title+" 的模組"} value={x.module_key} disabled={busy} onChange={e=>{
 const key=e.target.value;
 set(groupLessons([...list.filter(v=>v.id!==x.id),{...x,module_key:key}]));
 tell('尚未儲存');
 }}>{courseModules.map(m=><option key={m}>{m}</option>)}</select>
 <button aria-label="上移" disabled={!i||busy||list[i-1]?.module_key!==x.module_key} onClick={()=>move(i,i-1)}>↑</button>
 <button aria-label="下移" disabled={i===list.length-1||busy||list[i+1]?.module_key!==x.module_key} onClick={()=>move(i,i+1)}>↓</button></div>)}
 <button className="my-3 rounded-lg bg-cyan-300 p-2 text-black" disabled={busy} onClick={async()=>{
 lock(true);try{tell(await reorderCourse(cid,items.map(x=>x.id),list.map(x=>x.id),items.map(x=>x.module_key),list.map(x=>x.module_key))?'已儲存':'未儲存，請重新載入並確認分類與順序')}catch{tell('儲存失敗')}finally{lock(false)}
 }}>儲存排序</button> <button className="mx-3" disabled={busy} onClick={()=>{set(groupLessons(items));tell("")}}>取消調整</button><span role="status">{msg}</span></details>
}
