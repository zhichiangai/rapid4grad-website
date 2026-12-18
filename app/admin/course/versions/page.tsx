/* eslint-disable @typescript-eslint/no-explicit-any */
import CourseMutationForm from "@/components/admin/CourseMutationForm";
import {verifiedHandout} from '@/lib/course/verified-handout';
import type {SupabaseClient} from '@supabase/supabase-js';
import Link from 'next/link';
import {redirect} from 'next/navigation';
import {requireAdminContext} from '@/lib/admin/authorization';
import {signMuxPlaybackToken} from '@/lib/course/mux';
import Upload from './Upload';
import Preview from './Player';
const path='/admin/course/versions';
export default async function Versions({searchParams}:{searchParams:Promise<{lesson:string;preview?:string;t?:string;result?:string}>}){
 const {lesson,preview,result,t}=await searchParams;
 const start=t&&/^\d{1,5}$/.test(t)?Math.min(Number(t),86400):0;
 const {admin}=await requireAdminContext(path);
 const db=admin as any;
 const [l,v,s,h,m,storage]=await Promise.all([
 db.from('course_lessons').select('title,is_published,video_external_id,handout_id,material_url,release_key').eq('id',lesson).single(),
 db.from('course_video_versions').select('id,version_number,status,has_snapshot,handout_snapshot,material_snapshot,archive_requested_at,retired_at,playback_id,created_at,activated_at').eq('lesson_id',lesson).order('version_number',{ascending:false}),
 db.rpc('version_metrics',{lid:lesson}),
 db.from('course_switches').select('version_id,note,switched_at').eq('lesson_id',lesson).order('switched_at',{ascending:false}).limit(50),
 db.from('lesson_handouts').select('id,title,bytes,uploaded_at').eq('lesson_id',lesson).order('uploaded_at',{ascending:false}),db.rpc('lesson_storage',{lid:lesson})]);
 if(l.error||v.error)return <p>無法讀取版本，請返回課程庫重試。</p>;
 const current=l.data.video_external_id;
 const candidate=v.data.find((x:any)=>x.id===preview && x.playback_id && ['ready','retired'].includes(x.status));
 const sandbox=process.env.RAPID_SIMPLE_PREVIEW==="1"&&process.env.RAPID_ENV==="local"&&process.env.VERCEL_ENV!=="production"&&/^http:\/\/127\.0\.0\.1:5499[89]$/.test(process.env.NEXT_PUBLIC_SUPABASE_URL??"");
 const handout=l.data.handout_id,release=l.data.release_key;
 const targetPdf=candidate?.has_snapshot?candidate.handout_snapshot:handout;
 const targetLink=candidate?.has_snapshot?candidate.material_snapshot:l.data.material_url;
 const pdfTitle=m.data?.find((pdf:any)=>pdf.id===targetPdf)?.title;
 const material=l.data.material_url;
 const previous=v.data.filter((x:any)=>x.status==='retired').sort((a:any,b:any)=>(Date.parse(b.retired_at)||0)-(Date.parse(a.retired_at)||0)||b.version_number-a.version_number)[0]?.id;
 async function flag(form:FormData){
  'use server';
  const {admin}=await requireAdminContext(path);
  const id=form.get('id');
  const {error}=await (admin as any).rpc('mark_course_archive',{lid:lesson,vid:id,expected_release:release,requested:!form.has('cancel')});
  redirect(path+'?lesson='+lesson+'&result='+(error?'failed':'archive'));
 }
 async function selectPdf(form:FormData){
  'use server';
  const {admin}=await requireAdminContext(path);
  const selected=form.get('id');
  if(typeof selected!=='string'||(selected&&!(await verifiedHandout(admin as SupabaseClient,lesson,selected))))redirect(path+'?lesson='+lesson+'&result=missing');
  const {error}=await (admin as any).rpc('choose_handout',{lid:lesson,selected:selected||null,expected:handout,release});
  redirect(path+'?lesson='+lesson+'&result='+(error?'failed':'pdf'));
 }
 async function activate(form:FormData){
  'use server';
  const {admin,user}=await requireAdminContext(path);
  if(sandbox||!candidate||!form.has('confirmed'))return;
  if(targetPdf&&!(await verifiedHandout(admin as SupabaseClient,lesson,targetPdf)))redirect(path+'?lesson='+lesson+'&result=missing');
  const {error}=await (admin as any).rpc('activate_video',{lid:lesson,vid:candidate.id,expected:current,expected_release:release,expected_pdf:handout,expected_material:material,actor:user.id,kind:String(form.get('kind')),note:String(form.get('note')??'')});
  redirect(path+'?lesson='+lesson+'&result='+(error?'failed':'ok'));
 }
 return <section className="mx-auto max-w-4xl space-y-5">
 <Link className="text-cyan-300" href={'/admin/course?edit='+lesson}>← 返回單元</Link>
 <h1 className="text-2xl font-bold">{l.data.title} · 影片版本</h1>
 <p>{l.data.is_published?'已上架，切換後新播放會使用選定版本':'尚未上架，選用後仍需另外發布'}</p>
 {result&&<p role="status">{result==='missing'?'講義檔案無法核實，原設定已保留。請先確認 PDF 原檔及儲存服務。':result==='archive'?'已更新封存清單':result==='pdf'?'講義已更新':result==='ok'?'版本已切換':'未完成變更。請重新整理，核對目前影片、講義及封存狀態後再試。'}</p>}
 {storage.data&&<details className="rounded-xl border border-white/15 p-4"><summary>儲存用量 · {storage.data.assets} 支影片 · {(storage.data.bytes/1e6).toFixed(2)} MB 講義</summary>
 <p>已知影片共 {Math.ceil(storage.data.seconds/60)} 分鐘，另有 {storage.data.unknown} 支缺少時長。待封存 {storage.data.candidates} 支。</p>
 <p>目前只列出待處理項目，保留全部原檔，不會降低 Mux 帳單。現行與上一版保留供快速回復。</p></details>}
 {preview&&t!==undefined&&<p className="text-cyan-200">提問時間 {Math.floor(start/60)}:{String(start%60).padStart(2,"0")} · {candidate?"僅預覽提問時的版本":"原版目前無法播放，未改用其他影片"}　<Link href="/admin/course?view=questions">返回提問</Link></p>}
 {candidate&&<><h2>預覽 V{candidate.version_number}</h2>{sandbox?<><video className="w-full rounded-xl" controls playsInline preload="metadata" src={process.env.NEXT_PUBLIC_SUPABASE_URL+"/local-preview.webm"}/><p className="text-sm text-cyan-200">本機無聲測試片 · 可播放及暫停，範例不執行版本切換。</p></>:<Preview start={start} id={candidate.playback_id} token={await signMuxPlaybackToken(candidate.playback_id)}/>}
 {t===undefined&&candidate.playback_id!==current&&<CourseMutationForm action={activate} fieldsClassName="grid gap-4">
 <label>學生續播方式 <select name="kind" defaultValue="refresh" className="rounded bg-slate-800 p-2">
 <option value="minor">小幅修正 · 時間軸相同，延續進度</option>
 <option value="refresh">內容更新 · 讓學生選擇續播或重看</option>
 <option value="remake">重新錄製 · 從頭播放，保留完成紀錄</option>
 </select></label>
 <div className="space-y-2 rounded-xl bg-white/5 p-4">
 <p>{l.data.is_published?"已上架，確認後學生下次開啟就會看到此版本。":"切換後仍維持未上架。"}</p>
 <p>{candidate.has_snapshot?"將還原當時的講義與教材連結":"將沿用目前的講義與教材連結"}</p>
 <p>講義　{targetPdf?<a className="text-cyan-300" href={'/api/course/handout?lesson='+lesson+'&preview='+targetPdf} target="_blank" rel="noreferrer">{pdfTitle??"開啟講義"} ↗</a>:"無"}</p>
 <p>教材　{targetLink&&/^https?:\/\//i.test(targetLink)?<a className="break-all text-cyan-300" href={targetLink} target="_blank" rel="noreferrer">{targetLink} ↗</a>:targetLink?"連結格式無效":"無"}</p>
 </div>
 <input className="rounded-lg bg-slate-800 p-3" name="note" placeholder="更新原因（選填）" maxLength={500}/>
 <label><input type="checkbox" name="confirmed" required/> 已核對影片、字幕與講義，確認切換至 V{candidate.version_number}</label>
 <button disabled={sandbox} className="rounded-lg bg-cyan-300 p-3 text-slate-950 disabled:opacity-50">{candidate.status==='retired'?'回復此版本':'選用此版本'}</button></CourseMutationForm>}</>}
 <p className="text-sm text-slate-400">以下按版本統計所有已關聯的播放工作階段，歷史未標記版本的紀錄不納入。完成事件不等於看完所有片段。</p>
 {v.data.map((x:any)=>{
 const {viewers=0,plays=0,finished=0,early=0,seconds=0,bins=[]}=s.data?.[x.id]??{};
 return <article id={"version-"+x.id} key={x.id} className="rounded-xl border border-white/15 p-4">
 <strong>V{x.version_number} · {x.playback_id&&x.playback_id===current?'目前選用':x.status==='processing'?'處理中':x.status==='errored'?'處理失敗':x.status==='retired'?'歷史版本':!x.playback_id?'無播放檔案':'待選用'}</strong>
 {!x.playback_id && x.status==="ready" && <p className="text-sm text-amber-200">{process.env.RAPID_SIMPLE_PREVIEW==="1"?"本機示範資料，沒有實際影片。可查看下方的觀看熱區和講義紀錄。":"缺少播放資料，目前無法預覽或選用。"}</p>}
 {x.playback_id&&<Link className="float-right text-cyan-300" href={path+'?lesson='+lesson+'&preview='+x.id}>預覽與切換</Link>}
 <p>{new Date(x.created_at).toLocaleDateString('zh-TW',{timeZone:'Asia/Taipei'})} · {s.error?'統計讀取失敗':viewers?viewers+' 人觀看 · '+plays+' 次播放 · '+Math.round(100*finished/viewers)+'% 完成':'尚無觀看資料'}</p>
 {early>0&&<p>最近啟用起首 30 天 · {early} 次播放 · 平均 {seconds} 秒 · {Date.now()-Date.parse(x.activated_at)<2592000000?'仍在累積':'已滿 30 天'}</p>}
 {x.status==='retired'&&(x.id!==previous||x.archive_requested_at)&&<CourseMutationForm action={flag}><input type="hidden" name="id" value={x.id}/><button name={x.archive_requested_at?'cancel':'queue'} className="py-2 text-cyan-200">{x.archive_requested_at?'取消待封存':'列入待封存'}</button></CourseMutationForm>}
 <details className="mt-3"><summary>觀看與跳轉熱區</summary>
 <p>每 30 秒區段的不重複人數。按完整片段紀錄統計，僅供觀察，無法判斷學生是否理解。</p>
 {s.error?'片段讀取失敗':!bins.length?'尚無片段':bins.map(([i,...counts]:number[])=><div key={i} className="my-2">
 {Math.floor(i/2)}:{i%2?'30':'00'} · 觀看 {counts[0]} · 回看 {counts[1]} · 跳過 {counts[2]}
 <div className="h-1 bg-cyan-300" style={{width:Math.min(100,100*counts[0]/Math.max(viewers,1))+'%'}}/></div>)}</details></article>})}
 <details className="rounded-xl border border-white/15 p-4"><summary>PDF 講義與歷史版本 · {m.data?.length??0} 份</summary>
 <p className="mt-3 text-sm text-amber-200">資料庫備份只保留講義紀錄。請另外保存 PDF 原檔，供日後回復。</p>
 <p>單份最多 4 MB，請先核對再選用。已上架單元會立即更新。公開試看的講義也會公開。</p>
 <Upload lesson={lesson}/>
 {m.error?'講義暫時無法載入':m.data.map((x:any)=><CourseMutationForm key={x.id} action={selectPdf} fieldsClassName="flex flex-wrap gap-4 py-3">
 <a className="text-cyan-200" href={'/api/course/handout?lesson='+lesson+'&preview='+x.id}>{x.title} · {Math.ceil(x.bytes/1000)} KB · {new Date(x.uploaded_at).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'})}</a>
 <button name="id" value={x.id===handout?'':x.id}>{x.id===handout?'解除目前講義':'選用此份'}</button></CourseMutationForm>)}
 </details>
 <details><summary>最近 50 次切換紀錄</summary>{h.error?'暫時無法載入':h.data.map((r:any)=><p key={r.switched_at}>{new Date(r.switched_at).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'})} · V{v.data.find((x:any)=>x.id===r.version_id)?.version_number} · {r.note||'無備註'}</p>)}</details>
 </section>
}
