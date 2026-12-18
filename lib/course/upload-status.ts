export async function readUploadStatus(lesson:string,upload:string,signal:AbortSignal,request=fetch){
  const url='/api/admin/course/lessons/'+encodeURIComponent(lesson)+'/status?'+new URLSearchParams({upload});
  const response=await request(url,{cache:'no-store',signal});
  if(!response.ok) throw Error('status unavailable');
  const result=await response.json();
  if(!result.success || result.uploadId!==upload || !['processing','ready','errored','retired'].includes(result.status)) throw Error('status mismatch');
  return result.status as 'processing'|'ready'|'errored'|'retired';
}

export function trackUpload(lesson:string,upload:string,notify:(status:'ready'|'errored'|'unknown'|'retired')=>void){
  const controller=new AbortController();
  let attempts=0;
  async function poll(){
    let state;
    try { state=await readUploadStatus(lesson,upload,controller.signal); }
    catch { state='unknown' as const; }
    if(controller.signal.aborted)return;
    if(state==='ready'||state==='errored'||state==='retired')return notify(state);
    if(++attempts>=90)return notify('unknown');
    timer=setTimeout(poll,state==='processing'?5000:10000);
  }
  let timer=setTimeout(poll,3000);
  return ()=>{controller.abort();clearTimeout(timer)};
}
