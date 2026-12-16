export function WeeklyCheckInStatusCard({hasHistory}:{hasHistory:boolean}){
return <div className="rounded-2xl border border-cyan-300/20 bg-cyan-400/10 p-5 text-cyan-100">{hasHistory?"回顧上週計畫，再決定這週要做什麼。":"從這週完成的一件事開始，記下困難與下一步。"}</div>
}