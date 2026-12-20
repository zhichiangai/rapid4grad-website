"use client";
import { useState } from "react";
export function MeetingTime({ disabled = false, initial = "", past = false }: { disabled?: boolean; initial?: string; past?:boolean }) {
  const [date, setDate] = useState(initial.slice(0,10)),
    [hour, setHour] = useState(initial ? Number(initial.slice(11,13)) % 12 || 12 : 2),
    [minutes, setMinutes] = useState(initial.slice(14,16) || "00"),
    [pm, setPm] = useState(initial && Number(initial.slice(11,13)) < 12 ? "上午" : "下午"),
    [repeat, cycle] = useState("");
  const value = date
    ? date +
      "T" +
      String((hour % 12) + (pm === "下午" ? 12 : 0)).padStart(2, "0") +
      ":" +
      minutes
    : "";
  const week = date
    ? new Date(date + "T12:00:00+08:00").toLocaleDateString("zh-TW", {
        timeZone: "Asia/Taipei",
        weekday: "long",
      })
    : "";
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: "研究 Meeting",
    ctz: "Asia/Taipei",
    dates: "",
  });
  if (date) {
    const start = Date.parse(value + "+08:00");
    params.set(
      "dates",
      [start, start + 3600000]
        .map(
          (x) =>
            new Date(x).toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z",
        )
        .join("/"),
    );
    if (repeat) params.set("recur", "RRULE:FREQ=WEEKLY;INTERVAL=" + repeat);
  }
  const cls = "rounded-lg bg-slate-900 p-2 text-white border border-white/15";
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-3 text-sm">
      <legend>Meeting 日期與時間（台北）</legend>
      <div className="flex flex-wrap items-center gap-2">
        <input
          className={cls + " min-w-0 [color-scheme:dark]"}
          aria-label="會議日期"
          type="date"
          required
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
        <strong aria-live="polite" className="text-cyan-200">
          {week}
        </strong>
      </div>
      <div className="flex flex-wrap gap-2">
        <select
          aria-label="時段"
          className={cls}
          value={pm}
          onChange={(e) => setPm(e.target.value)}
        >
          <option>上午</option>
          <option>下午</option>
        </select>
        <select
          aria-label="小時"
          className={cls}
          value={hour}
          onChange={(e) => setHour(+e.target.value)}
        >
          {Array.from({ length: 12 }, (_, i) => (
            <option key={i} value={i + 1}>
              {i + 1} 時
            </option>
          ))}
        </select>
        <select
          aria-label="分鐘"
          className={cls}
          value={minutes}
          onChange={(e) => setMinutes(e.target.value)}
        >
          {Array.from({ length: 60 }, (_, i) => (
            <option key={i} value={String(i).padStart(2, "0")}>
              {String(i).padStart(2, "0")} 分
            </option>
          ))}
        </select>
      </div>
      <input type="hidden" name="meeting_at" value={value} />
      {date && !past && (
        <details>
          <summary className="cursor-pointer text-cyan-200">
            加入 Google 日曆
          </summary>
          <p className="my-2">
            預設一小時。重複只適用於 Google 日曆，本站另存單次會議。
          </p>
          <select
            aria-label="日曆週期"
            className={cls}
            value={repeat}
            onChange={(e) => cycle(e.target.value)}
          >
            <option value="">單次</option>
            <option value="1">每週</option>
            <option value="2">隔週</option>
          </select>{" "}
          <a
            target="_blank"
            rel="noreferrer"
            href={"https://calendar.google.com/calendar/render?" + params}
          >
            前往日曆確認 ↗
          </a>
        </details>
      )}
    </fieldset>
  );
}
