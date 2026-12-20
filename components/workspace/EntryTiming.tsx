"use client";

import { useEffect, useState } from "react";

// Local, opt-in diagnostics. No transport, identifiers, URLs or session data.
export function EntryTiming({server}:{server:Record<string,number>}) {
  const [result,setResult]=useState("");
  useEffect(()=>{
    if(location.hash!=="#entry-timing")return;
    const ready=Math.round(performance.now());
    function show(){
      const nav=performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
      if(!nav)return;
      const stats:Record<string,number>={...server,ready,
        connect:nav.requestStart,ttfb:nav.responseStart,html:nav.responseEnd,
        fcp:performance.getEntriesByName("first-contentful-paint")[0]?.startTime??0,
        jsEnd:Math.max(0,...(performance.getEntriesByType("resource") as PerformanceResourceTiming[])
          .filter(r=>r.initiatorType==="script"&&r.startTime<ready).map(r=>r.responseEnd))};
      for(const t of nav.serverTiming??[])if(["auth","role","refresh"].includes(t.name))stats[t.name]=t.duration;
      setResult(Object.entries(stats).map(([k,v])=>k+"="+Math.round(v)).join(" "));
    }
    const timer=setTimeout(show,350);
    return ()=>clearTimeout(timer);
  },[server]);
  return result?<output className="fixed bottom-0 left-0 z-50 max-w-full bg-black p-2 text-xs text-white pointer-events-none">Entry ms {result}</output>:null;
}
