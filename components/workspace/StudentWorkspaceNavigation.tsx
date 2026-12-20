"use client";

import {usePathname,useSearchParams,useRouter} from "next/navigation";
import Link from "@/components/NavigationLink";
import { useEffect, useRef, useState } from "react";
import { StudentSignOutButton } from "@/components/workspace/StudentSignOutButton";

export const studentWorkspaceGroups = [
  { label: "工具", links: [
    {href:"/dashboard?view=projects",label:"我的研究"},
    {href:"/dashboard/meetings",label:"Meeting"},
    {href:"/dashboard/ai-command",label:"AI 工具箱"},
    {href: "/dashboard/course", label: "我的課程"},
    {href:"/dashboard/guide",label:"研究指南"},
  ] },
  {label:"帳號",links:[
    {href:"/dashboard?view=settings",label:"背景與提醒"},
    {href:"/dashboard/advisor-profile",label:"指導偏好"},
    {href:"/account/security",label:"帳號安全"},
  ] },
] as const;

export type StudentNavigationCapabilities = {
  course: {
    canOpenLearningCenter: boolean;
  };
};

export const studentWorkspaceLinks = ([] as Array<{ href: string; label: string }>).concat(
  ...studentWorkspaceGroups.map((group) => group.links as readonly { href: string; label: string }[]),
);
export type StudentWorkspaceHref = string;

type StudentWorkspaceNavigationProps = {
  isAdmin?:boolean;
  previewMode?: boolean;
  activeHref?: StudentWorkspaceHref;
  onPreviewNavigate?: (href: StudentWorkspaceHref) => void;
  capabilities?: StudentNavigationCapabilities;
};

export function StudentWorkspaceNavigation({ isAdmin, previewMode = false, activeHref, onPreviewNavigate, capabilities }: StudentWorkspaceNavigationProps) {
  const path=usePathname();
  const view=useSearchParams().get("view");
  const current=activeHref??(view?path+"?view="+view:path);
  const [menuOpen, setMenuOpen] = useState(false);
  const router=useRouter();
  const warmed=useRef(new Set<string>());
  useEffect(()=>{
    if(previewMode || isAdmin || document.visibilityState!=="visible") return;
    const network=(navigator as Navigator & {connection?:{saveData?:boolean;effectiveType?:string}}).connection;
    if(network?.saveData || network?.effectiveType?.includes("2g")) return;
    // Only five read-only student destinations. Never warm a player, media URL,
    // account mutation or admin route. No periodic or on-invalidation retry.
    const candidates=path.startsWith("/dashboard")
      ? studentWorkspaceGroups[0].links
      : studentWorkspaceGroups[0].links.slice(0,1);
    const timers=candidates.filter(({href})=>href!==current && !warmed.current.has(href))
      .map(({href},index)=>setTimeout(()=>{
        if(document.visibilityState!=="visible" || warmed.current.has(href))return;
        warmed.current.add(href);
        router.prefetch(href);
      },menuOpen ? 0 : 60 + index*110));
    return ()=>timers.forEach(clearTimeout);
  },[router,path,current,menuOpen,previewMode,isAdmin]);
  useEffect(() => {
    if (!menuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [menuOpen]);
  const navigate = (href: StudentWorkspaceHref) => {
    onPreviewNavigate?.(href);
    setMenuOpen(false);
  };
  const linkClass = (active: boolean) => `block rounded-xl px-3 py-2 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70 ${active ? "bg-cyan-400/15 text-cyan-50" : "text-slate-300 hover:bg-white/[0.06] hover:text-white"}`;
  const renderLink = (link: {href:StudentWorkspaceHref;label:string}) => {
    const {href,label}=link;
    const active = current===href;
    const className = linkClass(active);
    return previewMode ? (
      <button type="button" key={href} onClick={() => onPreviewNavigate?.(link.href)} aria-current={activeHref === link.href ? "page" : undefined} className={`${className} w-full text-left`}>{label}</button>
    ) : (
      <Link key={href} href={href} prefetch={false} onClick={e=>{setMenuOpen(false);e.currentTarget.closest("details")?.removeAttribute("open")}} aria-current={active ? "page" : undefined} className={className}>{label}</Link>
    );
  };
  const groups = studentWorkspaceGroups.map((group) => ({
    ...group,
    links: group.links.filter((link) => (
      (link.href !== "/dashboard/course" || capabilities?.course.canOpenLearningCenter !== false)
    )),
  })).filter((group) => group.links.length > 0);

  return (
    <header className="relative z-30 border-b border-white/10 bg-slate-950/95 px-4 py-4 backdrop-blur">
      <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4">
        {previewMode ? <button type="button" onClick={() => navigate("/dashboard")} className="font-semibold tracking-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70">RAPID4GRAD</button> : <Link prefetch={true} href="/dashboard" className="font-semibold tracking-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70">RAPID4GRAD</Link>}
        <button type="button" aria-expanded={menuOpen} aria-controls="student-workspace-menu" onClick={() => setMenuOpen((open) => !open)} className="rounded-xl border border-white/10 px-3 py-2 text-sm text-slate-200 hover:border-cyan-300/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70 md:hidden">{menuOpen ? "關閉選單" : "選單"}</button>
        <nav id="student-workspace-menu" aria-label="學生工作台導覽" className={`${menuOpen ? "absolute inset-x-4 top-[4.5rem] z-20 block max-h-[75vh] overflow-auto" : "hidden"} min-w-0 flex-1 rounded-2xl border border-white/10 bg-slate-950 p-3 shadow-2xl shadow-black/30 md:static md:block md:border-0 md:bg-transparent md:p-0 md:shadow-none`}>
          <div className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-center md:justify-end">
            {isAdmin && !previewMode && renderLink({href:"/admin",label:"營運控制台"})}
            {groups.map((group,i)=>i===0?
              <div key={group.label} className="flex flex-col md:flex-row md:flex-wrap">{group.links.map(renderLink)}</div>:
              <details key={group.label} className="relative" name="workspace-sections">
                <summary className="cursor-pointer px-3 py-2 text-sm text-cyan-200">{group.label}</summary>
                <div className="min-w-44 rounded-xl border border-white/10 bg-slate-900 p-2 shadow-2xl md:absolute md:right-0">
                  {group.links.map(renderLink)}
                  {isAdmin && !previewMode && renderLink({href:"/admin",label:"營運控制台"})}
                </div>
              </details>)}
            {!previewMode ? <div className="border-t border-white/10 pt-3 md:border-l md:border-t-0 md:pl-3 md:pt-0"><StudentSignOutButton /></div> : null}
          </div>
        </nav>
      </div>
    </header>
  );
}
