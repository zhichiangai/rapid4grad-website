export type Run = { id: string; at: string; source: string; state: string };
export function stamp(at: string) {
  return new Date(Date.parse(at) + 8 * 3600000)
    .toISOString()
    .slice(0, 19)
    .replace("T", " ");
}
export function confirmation(run: Run) {
  return stamp(run.at).slice(0, 10) + " #" + run.id;
}
export function eligible(r: Run) {
  return !r.source && r.state === "success" && /^\d{1,20}$/.test(r.id);
}
export function canRestore(runs: Run[], id: string, value: string) {
  return runs.some(
    (r) => eligible(r) && r.id === id && confirmation(r) === value.trim(),
  );
}

export function retainedRuns(runs: Run[]) {
  const pin = "50127286377";
  const day = (r: Run) => stamp(r.at).slice(0,10);
  const dates = [...new Set(runs.filter(r => eligible(r) && r.id !== pin).map(day))].sort().slice(-5);
  return runs.filter(r => !eligible(r) || r.id === pin || dates.includes(day(r)));
}
