export const courseModules=['Research','Application','Presentation','Interpersonal','Direction'];
export function groupLessons<T extends {module_key:string}>(items:T[]){
  const rank=(key:string)=>courseModules.includes(key)?courseModules.indexOf(key):courseModules.length;
  return [...items].sort((a,b)=>rank(a.module_key)-rank(b.module_key)||a.module_key.localeCompare(b.module_key));
}
export function moveLesson<T extends {module_key:string}>(items:T[],from:number,to:number){
  if(!items[from]||!items[to]||from===to)return items;
  const next=[...items];
  const [item]=next.splice(from,1);
  next.splice(to,0,{...item,module_key:items[to].module_key});
  return next;
}
