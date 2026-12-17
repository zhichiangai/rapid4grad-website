// Drive creation dates, not runner time. Protect the pre-cutover recovery point.
export const protectedRun = "50127286377";
export function expired(files, folder, now = Date.now()) {
  const rows = new Map();
  for (const f of files) {
    const match = /^rapid-ktfvscyxsdrcrbaemlbl-([0-9]{1,20})[.]dump[.]gcm$/.exec(f.name);
    const ts = Date.parse(f.createdTime);
    if (!match || !f.id || !Number.isFinite(ts) || ts > now ||
        f.shared !== false || f.trashed !== false || f.ownedByMe !== true ||
        f.parents?.length !== 1 || f.parents[0] !== folder ||
        !(Number(f.size)>28) || f.description !== "rapid-verified-v1:"+f.id+":"+f.size) continue;
    rows.set(f.id,{file:f,run:match[1],day:new Date(ts+28800000).toISOString().slice(0,10)});
  }
  const days = [...new Set([...rows.values()].filter(x=>x.run!==protectedRun).map(x=>x.day))].sort();
  const cutoff = days.at(-5);
  if (!cutoff) return [];
  return [...rows.values()].filter(x=>x.day<cutoff && x.run!==protectedRun).map(x=>x.file);
}
export async function rotate(http, headers, folder, current) {
  const base="https://www.googleapis.com/drive/v3/files";
  const fields="id,name,description,parents,shared,trashed,ownedByMe,size,createdTime";
  const params=new URLSearchParams({q:"'"+folder+"' in parents and trashed=false",pageSize:"1000",fields:"nextPageToken,incompleteSearch,files("+fields+")"});
  const all=[];
  for (;;) {
    const page=await (await http(base+"?"+params,{headers})).json();
    if(page.incompleteSearch)throw Error("incomplete listing");
    all.push(...page.files);
    if(!page.nextPageToken)break;
    params.set("pageToken",page.nextPageToken);
  }
  const newest=all.find(f=>f.id===current);
  if(!newest || newest.shared!==false || newest.description!=="rapid-verified-v1:"+current+":"+newest.size ||
     new Date(Date.parse(newest.createdTime)+28800000).toISOString().slice(0,10)!==new Date(Date.now()+28800000).toISOString().slice(0,10))return;
  const old=expired(all,folder);
  for (const f of old) {
    if(f.id===current)continue;
    const url=base+"/"+encodeURIComponent(f.id);
    const response=await http(url+"?fields="+fields,{headers});
    const fresh=await response.json();
    if(!fields.split(",").every(k=>JSON.stringify(fresh[k])===JSON.stringify(f[k])))throw Error("metadata changed");
    const etag=response.headers.get("etag");
    const result=await (await http(url+"?fields=trashed",{method:"PATCH",headers:{...headers,"Content-Type":"application/json",...(etag?{"If-Match":etag}:{})},body:JSON.stringify({trashed:true})})).json();
    if(result.trashed!==true)throw Error("trash failed");
  }
  console.log("Expired archives moved to trash",old.length);
}
