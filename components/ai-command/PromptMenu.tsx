import { useEffect, useRef, useState, type ReactNode } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Workspace } from "@/components/workspace/ResearchDesk";

export type Background = { id: string; label: string; body: string };
export const menuItem =
  "block w-full rounded-xl px-3 py-2.5 text-left text-sm leading-5 text-slate-200 hover:bg-white/10 focus-visible:bg-white/10 [overflow-wrap:anywhere]";

export function PromptMenu({
  plus = false,
  children,
}: {
  plus?: boolean;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    function outside(e: Event) {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <div ref={root} className="relative shrink-0">
      <button
        type="button"
        ref={trigger}
        aria-label={plus ? "加入背景" : "更多選項"}
        aria-expanded={open}
        className={
          "grid size-10 place-items-center rounded-full text-slate-300 transition-colors hover:bg-white/15 hover:text-white aria-expanded:bg-white/15 " +
          (plus ? "bg-[#213147]" : "")
        }
        onClick={() => setOpen(!open)}
      >
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
          {plus ? (
            <path
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              d="M4 10h12M10 4v12"
            />
          ) : (
            [4, 10, 16].map((x) => (
              <circle key={x} cx={x} cy="10" r="1.8" fill="currentColor" />
            ))
          )}
        </svg>
      </button>
      {open && (
        <div
          className={
            "absolute z-20 max-h-[min(40dvh,19rem)] max-w-[calc(100vw-7rem)] overflow-y-auto rounded-2xl border border-white/10 bg-[#1a283b] p-1.5 shadow-xl shadow-black/30 " +
            (plus
              ? "bottom-full left-0 mb-2 w-60"
              : "right-0 top-full mt-1 w-48")
          }
        >
          {children(() => {
            setOpen(false);
            trigger.current?.focus();
          })}
        </div>
      )}
    </div>
  );
}

const categories = {
  研究背景: "沒有進行中的專案",
  教授偏好: "尚未設定教授偏好",
  "Meeting 摘要": "還沒有可用的 Meeting 摘要",
  研究待辦: "目前沒有未完成的待辦",
};
type Category = keyof typeof categories;
async function choices(kind: Category): Promise<Background[]> {
  const db = createClient();
  if (kind === "教授偏好") {
    const {
      data: { user },
    } = await db.auth.getUser();
    if (!user) throw Error();
    const { data, error } = await db
      .from("advisor_memories")
      .select("preference_style,common_questions,custom_notes")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    const body = [
      data?.preference_style,
      data?.common_questions?.join("、"),
      data?.custom_notes,
    ]
      .filter(Boolean)
      .join("\n");
    return body ? [{ id: "advisor", label: kind, body }] : [];
  }
  const { data, error } = await db.rpc("study_workspace", {
    op: "read",
    item: {},
  });
  if (error || !data) throw error;
  const { projects, preferences, meetings, entries, actions }: Workspace = data;
  if (kind === "研究背景")
    return projects
      .filter((p) => !p.archived)
      .map((p) => ({
        id: "project" + p.id,
        label: p.title,
        body: [
          p.goal,
          preferences?.topic,
          preferences?.field,
          preferences?.stage,
          ...(preferences?.needs ?? []).filter((m) => m.startsWith("方法：")),
        ]
          .filter(Boolean)
          .join("\n"),
      }));
  if (kind === "Meeting 摘要")
    return meetings
      .filter((m) => m.summary?.trim() && m.status !== "canceled")
      .map((m) => ({
        id: "meeting" + m.id,
        label:
          "Meeting " +
          new Date(m.meeting_at).toLocaleString("zh-TW", {
            timeZone: "Asia/Taipei",
            dateStyle: "short",
            timeStyle: "short",
          }),
        body: m.summary,
      }));
  return [...entries.filter((e) => e.kind === "task"), ...actions]
    .filter((t) => t.state !== "done" && t.state !== "canceled")
    .map((t) => ({
      id: "task" + t.id,
      label: t.title,
      body: ["研究待辦", t.due && "期限 " + t.due].filter(Boolean).join(" · "),
    }));
}
export function BackgroundPicker({
  selected,
  add,
}: {
  selected: Background[];
  add: (b: Background) => void;
}) {
  const [kind, select] = useState<Category | null>(null);
  const [items, setItems] = useState<Background[] | null>(null);
  const [failed, fail] = useState(false);
  useEffect(() => {
    if (!kind) return;
    let current = true;
    choices(kind).then(
      (list) => {
        if (current) setItems(list);
      },
      () => {
        if (current) fail(true);
      },
    );
    return () => {
      current = false;
    };
  }, [kind]);
  if (!kind)
    return (Object.keys(categories) as Category[]).map((k) => (
      <button
        key={k}
        className={menuItem}
        onClick={() => {
          select(k);
          setItems(null);
          fail(false);
        }}
      >
        {k}
      </button>
    ));
  return (
    <>
      <button
        className={menuItem + " text-cyan-200"}
        onClick={() => select(null)}
      >
        ‹ 返回 · {kind}
      </button>
      {items?.map((b) => {
        const used = selected.some((x) => x.id === b.id);
        return (
          <button
            key={b.id}
            disabled={used}
            className={menuItem + " disabled:opacity-50"}
            onClick={() => add(b)}
          >
            {b.label}
            {used && " ✓"}
            {b.body && (
              <span className="mt-1 line-clamp-2 text-xs text-slate-400">
                {b.body}
              </span>
            )}
          </button>
        );
      })}
      {!items?.length && (
        <p role="status" className="px-3 py-2 text-sm text-slate-300">
          {failed
            ? "無法讀取，請稍後重試"
            : items
              ? categories[kind]
              : "讀取中…"}
        </p>
      )}
    </>
  );
}
