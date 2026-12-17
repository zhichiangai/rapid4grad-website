"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  BackgroundPicker,
  PromptMenu,
  menuItem,
  type Background,
} from "./PromptMenu";
import {
  buildPromptPack,
  methodRule,
  platformRules,
} from "@/lib/prompt-builder/prompt-pack-builder";
import {
  PLATFORM_LABELS,
  TASK_LABELS_V3,
} from "@/lib/prompt-builder/prompt-pack-config";
import { buildAgentPack } from "@/lib/prompt-builder/agent-pack-builder";
import {
  AGENT_PLATFORM_LABELS,
  AGENT_TASK_LABELS,
} from "@/lib/prompt-builder/agent-pack-config";
import type {
  AgentPlatform,
  AgentTask,
} from "@/lib/prompt-builder/agent-pack-types";
import type {
  ResearchTask,
  MaterialType,
  ResearchConcern,
  StudentStage,
} from "@/lib/prompt-builder/types";
import {
  MATERIAL_TYPE_OPTIONS,
  STUDENT_STAGE_OPTIONS,
  RESEARCH_CONCERN_OPTIONS,
} from "./options";
import {scenarios} from "@/lib/prompt-builder/scenarios";
const platforms = ["chatgpt", "gemini", "claude", "grok"] as const;
const sites = [
  "https://chatgpt.com/",
  "https://gemini.google.com/",
  "https://claude.ai/",
  "https://grok.com/",
];
type Draft = {
  text: string;
  sources: Background[];
  mode: "brief" | "steps" | "agent";
  part: number;
  task: ResearchTask;
  material: MaterialType;
  concerns: ResearchConcern[];
  stage: StudentStage | "";
  agent: AgentPlatform;
  job: AgentTask;
  path: string;
  constraints: string;
  output: "fullPrompt" | "taskPrompt" | "skillBootstrapPrompt";
};
const defaults: [ResearchTask, MaterialType, ResearchConcern, AgentTask][] = [
  ["meeting", "slides", "advisor_questions", "slides"],
  ["logic", "abstract", "gap", "literature"],
  ["other", "progress", "advisor_questions", "paper"],
  ["logic", "draft", "overclaim", "literature"],
  ["draft", "draft", "all", "paper"],
  ["defense", "slides", "advisor_questions", "slides"],
  ["submission", "draft", "method", "paper"],
  ["meeting", "progress", "progress", "slides"],
  ["draft", "figures", "figure", "paper"],
  ["logic", "idea", "method", "experiment"],
];
function initial(i: number): Draft {
  const [task, material, concern, job] = defaults[i];
  return {
    text: "",
    sources: [],
    mode: "brief",
    part: -1,
    task,
    material,
    concerns: [concern],
    stage: "",
    agent: "codex",
    job,
    path: "",
    constraints: "",
    output: "fullPrompt",
  };
}
function compose(i: number, d: Draft, platform: number) {
  const context = [
    scenarios[i][2],
    ...d.sources.map((b) => [b.label, b.body].filter(Boolean).join("：")),
    d.text.trim() || (d.sources.length ? "" : "請先等我提供資料。"),
  ]
    .filter(Boolean)
    .join("\n");
  if (d.mode === "brief")
    return [
      "請以繁體中文協助我做研究。",
      "預設只根據提供的資料回答。不得捏造研究結果、來源或頁碼。缺少證據時請標記待確認。",
      methodRule,
      context,
      platformRules(platforms[platform]),
    ].join("\n");
  if (d.mode === "agent")
    return buildAgentPack({
      task: d.job,
      agentContext: context,
      workingPath: d.path,
      constraints: d.constraints,
    }).packs[d.agent][d.output];
  const pack = buildPromptPack({
    researchTask: d.task,
    materialType: d.material,
    studentStage: d.stage || undefined,
    concerns: d.concerns,
    userContext: context,
  }).packs[platforms[platform]];
  if (d.part === -2) return pack.setupPrompt + "\n" + context;
  if (d.part >= 0) return pack.steps[d.part].prompt;
  return [
    "依序執行下列五步，先完成第一步，等我確認才進到下一步。",
    ...pack.steps.map((s, j) => "【" + (j + 1) + " / 5】" + s.prompt),
  ].join("\n\n");
}
const input =
  "max-w-full min-w-0 rounded-xl border border-white/10 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-cyan-300";
function readIDs(key: string): number[] {
  try {
    const a = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(a)
      ? a.filter((i) => Number.isInteger(i) && scenarios[i])
      : [];
  } catch {
    return [];
  }
}
function remember(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}
export function QuickPrompt({ compact = false }: { compact?: boolean }) {
  const [active, pick] = useState(-1),
    [pin, focus] = useState(-1),
    [query, search] = useState(""),
    [notice, msg] = useState(""),
    [fallback, show] = useState(""),
    [stars, fav] = useState<number[]>([]),
    [recent, last] = useState<number[]>([]),
    [platform, choose] = useState(0);
  const [drafts, save] = useState<Record<number, Draft>>({});
  const [preview, peek] = useState(false);
  useEffect(() => {
    const v = new URL(location.href).searchParams.get("tool");
    if (!compact && v && scenarios[Number(v)]) {
      pick(Number(v));
      focus(Number(v));
    }
    fav(readIDs("rapidStars"));
    last(readIDs("rapidRecent"));
    try {
      const n = Number(localStorage.rapidAI);
      if (platforms[n]) choose(n);
    } catch {}
  }, [compact]);
  useEffect(() => {
    if (!notice || fallback) return;
    const t = setTimeout(() => msg(""), 2300);
    return () => clearTimeout(t);
  }, [notice, fallback]);
  function change(i: number, patch: Partial<Draft>) {
    save((prev) => ({
      ...prev,
      [i]: { ...(prev[i] ?? initial(i)), ...patch },
    }));
    msg("");
    show("");
  }
  async function copy(i: number, value: string) {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      show(value);
      msg("請選取指令文字手動複製");
      return;
    }
    show("");
    void fetch("/api/quiz/event",{method:"POST",body:"copy:"+i,keepalive:true}).catch(()=>{});
    msg("已複製「" + scenarios[i][0] + "」");
    const r = [i, ...readIDs("rapidRecent").filter((n) => n !== i)].slice(0, 5);
    remember("rapidRecent", r);
    // Avoid moving a row under the user's pointer while they edit.
    try {
      localStorage.rapidCopyCount = String(
        Number(localStorage.rapidCopyCount || 0) + 1,
      );
    } catch {}
  }
  const order = Array.from(
    new Set([pin, ...stars, ...recent, ...scenarios.map((_, i) => i)]),
  ).filter(
    (i) =>
      scenarios[i] &&
      (scenarios[i].join("") + (i === 1 ? "research gap" : ""))
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <section
      className={
        compact ? "" : "mx-auto max-w-3xl px-4 pb-24 pt-9 sm:px-6 sm:pt-14"
      }
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        {compact ? (
          <h2 className="text-2xl font-semibold">常用指令</h2>
        ) : (
          <h1 className="text-3xl font-semibold tracking-tight">AI 工具箱</h1>
        )}
        <div className="flex items-center gap-4 text-sm text-cyan-200">
          <Link
            href={compact ? "/dashboard/ai-command" : "/dashboard/ai-audit"}
          >
            {compact ? "全部工具 →" : "防電審查 →"}
          </Link>
          {!compact && (
            <Link className="text-slate-400" href="/dashboard/ai-audit/history">
              審查歷史
            </Link>
          )}
        </div>
      </header>
      {!compact && (
        <>
          <p className="mt-3 text-sm leading-6 text-slate-400">
            直接複製到 AI，或點「自訂」加入背景。
          </p>
          <div className="my-5 grid grid-cols-[1fr_auto] items-center gap-3 sm:grid-cols-[1fr_auto_auto]">
            <input
              type="search"
              aria-label="搜尋指令"
              placeholder="搜尋 Meeting、文獻、口試…"
              className={input + " col-span-2 bg-white/5 py-3 sm:col-span-1"}
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <select
              aria-label="慣用 AI"
              className={input + " min-h-11"}
              value={platform}
              onChange={(e) => {
                choose(+e.target.value);
                remember("rapidAI", +e.target.value);
                show("");
                msg("");
              }}
            >
              {platforms.map((a, i) => (
                <option key={a} value={i}>
                  {PLATFORM_LABELS[a]}
                </option>
              ))}
            </select>
            <a
              className="text-sm text-cyan-200"
              target="_blank"
              rel="noreferrer"
              href={sites[platform]}
            >
              開啟 AI ↗
            </a>
          </div>
        </>
      )}
      <div
        role="status"
        className={
          notice.startsWith("已複製「")
            ? "sr-only"
            : "pointer-events-none sticky top-2 z-10"
        }
      >
        {notice && (
          <div className="absolute inset-x-0 rounded-xl bg-cyan-100 px-4 py-3 text-center text-sm text-slate-950 shadow-lg">
            {notice}
          </div>
        )}
      </div>
      {fallback && (
        <div className="pt-14">
          <textarea
            aria-label="手動複製"
            readOnly
            autoFocus
            onFocus={(e) => e.target.select()}
            className={input + " w-full"}
            value={fallback}
          />
          <button
            onClick={() => {
              show("");
              msg("");
            }}
          >
            關閉
          </button>
        </div>
      )}
      {!order.length && <p>找不到相符的指令，請換個關鍵字。</p>}
      {order.slice(0, compact ? 3 : undefined).map((i) => {
        const open = !compact && active === i;
        const d = drafts[i] ?? initial(i);
        const value = compose(i, d, platform);
        const edit = (patch: Partial<Draft>) => change(i, patch);
        const toggle = () => {
          peek(false);
          pick(open ? -1 : i);
          show("");
          msg("");
        };
        const label =
          d.mode === "brief"
            ? d.text.trim() || d.sources.length
              ? "含自訂內容"
              : ""
            : d.mode === "agent"
              ? AGENT_PLATFORM_LABELS[d.agent]
              : d.part === -1
                ? "深度分析"
                : d.part === -2
                  ? "工作設定"
                  : "第 " + (d.part + 1) + " 步";

        const copied = notice === "已複製「" + scenarios[i][0] + "」";
        const copyButton = (
          <button
            aria-label="複製指令"
            className={
              "shrink-0 text-sm font-semibold transition-colors motion-reduce:transition-none " +
              (open
                ? "min-h-11 rounded-full bg-[#96ebef] px-4 text-slate-950 hover:bg-cyan-100 active:bg-cyan-300"
                : "min-h-11 text-cyan-200 hover:text-white")
            }
            onClick={() => copy(i, value)}
          >
            {copied ? "✓ 已複製" : "複製指令"}
          </button>
        );
        const starred = stars.includes(i);
        const favorite = (
          <button
            aria-label={"收藏" + scenarios[i][0]}
            aria-pressed={starred}
            className={
              open
                ? menuItem
                : "shrink-0 py-2 text-xl text-slate-400 hover:text-white aria-pressed:text-cyan-200"
            }
            onClick={() => {
              const a = stars.includes(i)
                ? stars.filter((n) => n !== i)
                : [i, ...stars];
              fav(a);
              remember("rapidStars", a);
            }}
          >
            {open ? (starred ? "取消收藏" : "加入收藏") : starred ? "★" : "☆"}
          </button>
        );
        return (
          <article
            key={i}
            aria-label={scenarios[i][0]}
            className={
              open
                ? "my-4 rounded-[26px] border border-white/[.08] bg-[#111c2c] p-4 shadow-xl shadow-black/10 sm:p-6"
                : "border-b border-white/[.08] px-1 py-3"
            }
          >
            <div className="flex items-center gap-2.5 sm:gap-4">
              {!compact && !open && favorite}
              <div className="min-w-0 flex-1">
                <h3
                  className={
                    open
                      ? "text-lg font-semibold tracking-tight"
                      : "text-sm font-medium sm:text-base"
                  }
                >
                  {scenarios[i][0]}
                </h3>
                {!open && label && (
                  <small className="text-cyan-200">{label}</small>
                )}
              </div>
              {compact ? (
                <Link
                  className="text-sm text-slate-300"
                  href={"/dashboard/ai-command?tool=" + i}
                >
                  自訂
                </Link>
              ) : open ? (
                <PromptMenu>
                  {(close) => (
                    <>
                      <button
                        className={menuItem}
                        onClick={() => {
                          close();
                          toggle();
                        }}
                      >
                        收合自訂
                      </button>
                      {favorite}
                      <button
                        className={menuItem}
                        onClick={async () => {
                          close();
                          show("");
                          const url =
                            location.origin + "/dashboard/ai-command?tool=" + i;
                          try {
                            await navigator.clipboard.writeText(url);
                            msg("已複製連結，不含研究資料");
                          } catch {
                            show(url);
                            msg("請手動複製連結");
                          }
                        }}
                      >
                        複製連結
                      </button>
                      <button
                        className={menuItem}
                        onClick={() => {
                          close();
                          edit({
                            mode: d.mode === "agent" ? "brief" : "agent",
                          });
                        }}
                      >
                        {d.mode === "agent"
                          ? "退出 Agent 模式"
                          : "進階 · Agent 執行包"}
                      </button>
                      <button
                        className={menuItem + " border-t border-white/10"}
                        onClick={() => {
                          close();
                          peek(false);
                          edit(initial(i));
                        }}
                      >
                        重設本項內容
                      </button>
                    </>
                  )}
                </PromptMenu>
              ) : (
                <button
                  className="shrink-0 py-3 text-sm text-slate-300 hover:text-white"
                  aria-expanded={false}
                  onClick={toggle}
                >
                  自訂
                </button>
              )}
              {!open && copyButton}
            </div>
            {open && (
              <div className="mt-4 space-y-4">
                <div className="flex flex-wrap items-center gap-3">
                  {d.mode === "agent" ? (
                    <button
                      className="text-sm text-cyan-200"
                      onClick={() => edit({ mode: "brief" })}
                    >
                      ‹ 退出 Agent 模式
                    </button>
                  ) : (
                    <div
                      role="group"
                      aria-label="指令格式"
                      className="inline-flex rounded-[15px] bg-[#091321] p-1 text-sm"
                    >
                      {(["brief", "steps"] as const).map((mode) => (
                        <button
                          key={mode}
                          aria-pressed={d.mode === mode}
                          onClick={() => edit({ mode, part: -1 })}
                          className="rounded-[11px] px-3.5 py-2 text-slate-300 transition-colors duration-200 motion-reduce:transition-none hover:text-white aria-pressed:bg-[#31445d] aria-pressed:text-white"
                        >
                          {mode === "brief" ? "快速指令" : "深度分析"}
                        </button>
                      ))}
                    </div>
                  )}
                  {d.mode === "brief" && (
                    <span className="text-xs text-slate-400">一次取得建議</span>
                  )}
                  {d.mode === "steps" && (
                    <select
                      className={input}
                      aria-label="分析範圍"
                      value={d.part}
                      onChange={(e) => edit({ part: +e.target.value })}
                    >
                      {[
                        "全部五步",
                        "1　理解內容",
                        "2　檢查證據",
                        "3　模擬追問",
                        "4　提出修正",
                        "5　整理下一步",
                      ].map((s, j) => (
                        <option key={s} value={j - 1}>
                          {s}
                        </option>
                      ))}
                      <option value={-2}>工作設定</option>
                    </select>
                  )}
                </div>
                {d.mode === "steps" && (
                  <details className="text-sm text-slate-300">
                    <summary className="cursor-pointer">調整分析重點</summary>
                    <div className="my-4 flex flex-wrap gap-2">
                      <select
                        className={input}
                        aria-label="研究任務"
                        value={d.task}
                        onChange={(e) =>
                          edit({ task: e.target.value as ResearchTask })
                        }
                      >
                        {Object.entries(TASK_LABELS_V3).map(([k, t]) => (
                          <option key={k} value={k}>
                            {t}
                          </option>
                        ))}
                      </select>
                      <select
                        className={input}
                        aria-label="研究內容"
                        value={d.material}
                        onChange={(e) =>
                          edit({ material: e.target.value as MaterialType })
                        }
                      >
                        {MATERIAL_TYPE_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                      <select
                        className={input}
                        aria-label="研究階段"
                        value={d.stage}
                        onChange={(e) =>
                          edit({ stage: e.target.value as Draft["stage"] })
                        }
                      >
                        <option value="">不限階段</option>
                        {STUDENT_STAGE_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {RESEARCH_CONCERN_OPTIONS.map((o) => (
                        <label key={o.value}>
                          <input
                            type="checkbox"
                            checked={d.concerns.includes(o.value)}
                            onChange={(e) =>
                              edit({
                                concerns: e.target.checked
                                  ? o.value === "all"
                                    ? ["all"]
                                    : [
                                        ...d.concerns.filter(
                                          (c) => c !== "all",
                                        ),
                                        o.value,
                                      ]
                                  : d.concerns.filter((c) => c !== o.value),
                              })
                            }
                          />{" "}
                          {o.label}
                        </label>
                      ))}
                    </div>
                  </details>
                )}
                {d.mode === "agent" && (
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <select
                      className={input}
                      aria-label="Agent 平台"
                      value={d.agent}
                      onChange={(e) =>
                        edit({ agent: e.target.value as AgentPlatform })
                      }
                    >
                      {Object.entries(AGENT_PLATFORM_LABELS).map(([k, t]) => (
                        <option key={k} value={k}>
                          {t}
                        </option>
                      ))}
                    </select>
                    <select
                      className={input}
                      aria-label="Agent 任務"
                      value={d.job}
                      onChange={(e) =>
                        edit({ job: e.target.value as AgentTask })
                      }
                    >
                      {Object.entries(AGENT_TASK_LABELS).map(([k, t]) => (
                        <option key={k} value={k}>
                          {t}
                        </option>
                      ))}
                    </select>
                    <input
                      className={input}
                      aria-label="工作路徑"
                      placeholder="工作路徑"
                      value={d.path}
                      onChange={(e) => edit({ path: e.target.value })}
                    />
                    <input
                      className={input}
                      aria-label="操作限制"
                      placeholder="操作限制"
                      value={d.constraints}
                      onChange={(e) => edit({ constraints: e.target.value })}
                    />
                    <select
                      className={input}
                      aria-label="Agent 內容"
                      value={d.output}
                      onChange={(e) =>
                        edit({ output: e.target.value as Draft["output"] })
                      }
                    >
                      <option value="fullPrompt">完整執行包</option>
                      <option value="taskPrompt">任務指令</option>
                      <option value="skillBootstrapPrompt">技能設定</option>
                    </select>
                  </div>
                )}

                <div className="rounded-[19px] border border-white/[.06] bg-[#091321] p-2.5 transition-colors focus-within:border-cyan-200/40 motion-reduce:transition-none">
                  {d.sources.length > 0 && (
                    <div className="flex flex-wrap gap-2 px-1 pt-1">
                      {d.sources.map((b) => (
                        <button
                          key={b.id}
                          aria-label={"移除" + b.label}
                          onClick={() =>
                            edit({
                              sources: d.sources.filter((x) => x.id !== b.id),
                            })
                          }
                          className="flex min-h-8 max-w-full items-center gap-2 rounded-full bg-cyan-200/10 px-3 text-xs text-cyan-100 hover:bg-cyan-200/20"
                        >
                          <span className="truncate">{b.label}</span>
                          <span aria-hidden="true" className="text-base">
                            ×
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                  <textarea
                    aria-label={scenarios[i][1] + "（選填）"}
                    placeholder={scenarios[i][1] + "（選填）"}
                    className="block min-h-28 max-h-64 w-full resize-none bg-transparent px-1.5 pt-2 leading-7 text-slate-100 outline-none placeholder:text-slate-400 [field-sizing:content] sm:text-[15px]"
                    value={d.text}
                    onChange={(e) => edit({ text: e.target.value })}
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <PromptMenu plus>
                      {(close) => (
                        <BackgroundPicker
                          selected={d.sources}
                          add={(b) => {
                            edit({ sources: [...d.sources, b] });
                            close();
                          }}
                        />
                      )}
                    </PromptMenu>
                    <button
                      aria-expanded={preview}
                      className="mr-auto min-h-11 px-1 text-sm text-slate-300 hover:text-white aria-expanded:text-cyan-200"
                      onClick={() => peek(!preview)}
                    >
                      {preview ? "收合預覽" : "預覽"}
                    </button>
                    {copyButton}
                  </div>
                  {preview && (
                    <pre
                      tabIndex={0}
                      aria-label="指令預覽"
                      className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap border-t border-white/10 px-2 py-4 font-sans text-sm leading-7 text-slate-300 [overflow-wrap:anywhere]"
                    >
                      {value}
                    </pre>
                  )}
                </div>
              </div>
            )}
          </article>
        );
      })}
    </section>
  );
}
