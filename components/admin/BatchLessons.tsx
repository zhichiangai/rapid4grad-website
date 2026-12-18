'use client';
import {trackUpload} from '@/lib/course/upload-status';
import {useEffect,useState} from 'react';
import {createDraftCourseLesson} from '@/app/admin/course/actions';
import {prepareUpload,uploadFile} from './MuxVideoUploader';
const modules:Record<string,string>={R:'Research',A:'Application',P:'Presentation',I:'Interpersonal',D:'Direction'};
type Row={file:File;title:string;key:string;status:string;id?:string;upload?:string};
function Transfer({lesson,upload,set}:{lesson:string;upload:string;set:React.Dispatch<React.SetStateAction<Row[]>>}){
 useEffect(()=>trackUpload(lesson,upload,state=>{
   const status={ready:'可預覽',errored:'轉檔失敗，請重試',unknown:'請查閱版本紀錄',retired:'歷史版本'}[state];
   set(old=>old.map(row=>row.upload===upload?{...row,status,upload:state==='errored'?undefined:upload}:row));
 }),[lesson,upload,set]);
 return null;
}
export default function BatchLessons({courses}:{courses:{id:string;title:string}[]}){
 const [rows,set]=useState<Row[]>([]);
 const [busy,lock]=useState(false);
 const [course,choose]=useState(courses[0]?.id??'');
 useEffect(()=>{if(!busy)return;function warn(e:BeforeUnloadEvent){e.preventDefault();e.returnValue=true}
 window.addEventListener('beforeunload',warn);return ()=>window.removeEventListener('beforeunload',warn)},[busy]);
 function add(files:FileList){
  if(busy)return;
  set(old=>old.concat(Array.from(files).sort((a,b)=>a.name.localeCompare(b.name,'zh',{numeric:true})).map(file=>{
   const match=/^([RAPID])\d+[-_ ]*/i.exec(file.name);
   return {file,key:match?.[1].toUpperCase()??'R',title:file.name.slice(match?.[0].length??0).replace(/(?:[_-]v\d+)?\.mp4$/i,''),status:'待上傳'}
  })));
 }
 function change(i:number,patch:Partial<Row>){set(old=>old.map((r,j)=>i===j?{...r,...patch}:r))}
 async function start(){
  lock(true);
  try{for(const [i,r] of rows.entries()){
   if(r.upload)continue;
   try{
    let id=r.id;
    if(!id){
     const data=new FormData();
     Object.entries({courseId:course,moduleKey:modules[r.key],title:r.title,accessLevel:'full_course'}).forEach(([k,v])=>data.set(k,v));
     const draft=await createDraftCourseLesson(data);
     if(!draft.success)throw Error();
     id=draft.lessonId as string;change(i,{id});
    }
    const ticket=await prepareUpload(id);
    await uploadFile(ticket.url,r.file,p=>change(i,{status:p+'%'}));
    change(i,{status:'轉檔中',upload:ticket.id});
   }catch{change(i,{status:'失敗，請重試'})}
  }}finally{lock(false)}
 }
 return <details className="my-4 rounded-xl border border-white/15 p-4">
 <summary className="cursor-pointer text-cyan-200">批次新增影片</summary>
 <p className="my-3">依檔名排序，例如 R01_研究方向.mp4。只建立購課學員草稿。傳輸完畢前請留在本頁。</p>
 <select className="bg-slate-900" value={course} disabled={busy||rows.some(r=>r.id)} onChange={e=>choose(e.target.value)}>{courses.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select>
 <label className="my-4 block border border-dashed p-5" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();add(e.dataTransfer.files)}}>拖入或選取 MP4 <input type="file" multiple accept=".mp4" disabled={busy} onChange={e=>{if(e.target.files)add(e.target.files);e.target.value=''}}/></label>
 {rows.map((r,i)=><div className="my-2 flex flex-wrap gap-3" key={i}>
 <select className="bg-slate-900" aria-label="模組" disabled={busy||!!r.id} value={r.key} onChange={e=>change(i,{key:e.target.value})}>{Object.entries(modules).map(([k,m])=><option key={k} value={k}>{m}</option>)}</select>
 <input className="bg-slate-900 p-2" aria-label="單元標題" disabled={busy||!!r.id} value={r.title} onChange={e=>change(i,{title:e.target.value})}/>
 <span>{/\.mp4$/i.test(r.file.name)?r.status:'僅支援 MP4'}</span>
 {r.id&&r.upload&&r.status==='轉檔中'&&<Transfer key={r.upload} lesson={r.id} upload={r.upload} set={set}/>}
 {r.id&&!busy&&<a href={'/admin/course/versions?lesson='+r.id}>版本紀錄</a>}
 {!busy&&<button onClick={()=>set(old=>old.filter((_,j)=>j!==i))}>移出佇列</button>}</div>)}
 <button className="rounded-xl bg-cyan-300 p-3 text-black disabled:opacity-50" disabled={busy||!course||!rows.some(r=>!r.upload)||rows.some(r=>!r.title.trim()||!r.file.size||!/\.mp4$/i.test(r.file.name))} onClick={start}>{busy?'傳輸中':'上傳未完成項目'}</button>
 </details>
}
