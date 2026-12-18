export async function reportPages<T>(fetchPage: (from:number,to:number)=>PromiseLike<{data:T[]|null,error:unknown}>) {
  const rows:T[]=[];
  for (;;) {
    const {data,error}=await fetchPage(rows.length, rows.length+499);
    if(error || !data) return {data:[],failed:true};
    rows.push(...data);
    if(data.length<500) return {data:rows,failed:false};
  }
}
