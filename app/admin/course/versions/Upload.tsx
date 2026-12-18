'use client';
import {useRouter} from 'next/navigation';
import {useState} from 'react';
import {maxHandoutBytes} from '@/lib/course/handout';
export default function Upload({lesson}:{lesson:string}){
 const router=useRouter();
 const [busy,set]=useState(false),[message,tell]=useState('');
 return <form className="my-4 flex flex-wrap items-center gap-3" onSubmit={async e=>{
  e.preventDefault(); const form=e.currentTarget;
  const file=new FormData(form).get('pdf');
  if(!(file instanceof File)||!file.size||file.size>maxHandoutBytes){tell('請選擇 4 MB 以內的 PDF');return}
  set(true);
  try{
   const res=await fetch('/api/admin/course/handouts?'+new URLSearchParams({lesson,title:file.name}),{method:'POST',headers:{'Content-Type':'application/pdf'},body:file});
   if(!res.ok){tell((await res.json()).error);return}
   form.reset();tell('已加入講義庫，選用後才會提供給學生。');router.refresh();
  }catch{tell('上傳狀態未確認，請重新整理檢查。')}finally{set(false)}
 }}>
 <input aria-label="選擇 PDF 講義" name="pdf" type="file" accept="application/pdf" required disabled={busy} className="max-w-full"/>
 <button disabled={busy} className="rounded-lg bg-cyan-300 p-2 text-black">{busy?'上傳中…':'加入講義庫'}</button><span role="status">{message}</span></form>
}
