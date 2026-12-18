export type IntelligenceSession = {
  lesson_id: string;
  user_id: string;
  duration_seconds: number | null;
  last_position_seconds: number;
  max_position_seconds: number;
  watch_time_seconds: number;
  completed_at: string | null;
  created_at?: string | null;
  last_seen_at?: string | null;
};

export type IntelligenceVersion = {
  id: string;
  lesson_id: string;
  version_number: number;
  video_provider: string;
  mux_asset_id: string | null;
  playback_id: string | null;
  status: "processing" | "ready" | "retired" | "errored";
  duration_seconds: number | null;
  activated_at: string | null;
  retired_at: string | null;
  created_at: string;
};

export type IntelligenceSegment = {
  lesson_id: string;
  user_id: string;
  start_seconds: number;
  end_seconds: number;
  transition_kind: "continuous" | "forward_skip" | "backward_replay";
};

export type IntelligenceQuestion = {
  id?: string;
  lesson_id: string;
  video_version_id?:string|null;
  timestamp_seconds: number;
  kind: "question" | "unclear";
  status: "open" | "answered" | "resolved";
  body?: string | null;
  admin_answer?: string | null;
};

export type LessonIntelligence = {
  lessonId: string;
  learners: number;
  starts: number;
  finishedLearners:number;
  learnerRate:number|null;
  openSignals:number;
  replayViewers:number;
  unfinished:number;
  completionRate: number | null;
  averageWatchSeconds: number | null;
  reached50: number;
  reached80: number;
  reached95: number;
  questions: number;
  unclearSignals: number;
  replayHotspots: number;

  sampleMessage: string | null;
};

function percentage(value: number, total: number) {
  return total > 0 ? Math.round((value / total) * 100) : null;
}

export function aggregateLessonIntelligence(
  lessonId: string,
  sessions: IntelligenceSession[],
  segments: IntelligenceSegment[],
  questions: IntelligenceQuestion[],
): LessonIntelligence {
  const lessonSessions = sessions.filter((item) => item.lesson_id === lessonId);
  const lessonSegments = segments.filter((item) => item.lesson_id === lessonId);
  const lessonQuestions = questions.filter((item) => item.lesson_id === lessonId);
  const users = new Set(lessonSessions.map((item) => item.user_id));
  const completed = lessonSessions.filter((item) => Boolean(item.completed_at));
  const finished = new Set(completed.map(s=>s.user_id));
  const reached = (threshold: number) => new Set(lessonSessions.filter((item) => {
    if (!item.duration_seconds || item.duration_seconds <= 0) return false;
    return item.max_position_seconds >= item.duration_seconds * threshold;
  }).map(row=>row.user_id)).size;
  const averageWatchSeconds = lessonSessions.length
    ? Math.round(lessonSessions.reduce((sum, item) => sum + item.watch_time_seconds, 0) / lessonSessions.length)
    : null;
  const replayHotspots = lessonSegments.filter((item) => item.transition_kind === "backward_replay").length;
  const replayViewers=new Set(lessonSegments.filter(s=>s.transition_kind==="backward_replay").map(s=>s.user_id)).size;
  const unfinished=new Set(lessonSessions.filter(s=>!finished.has(s.user_id)&&s.last_position_seconds>1).map(s=>s.user_id)).size;
  return {
    lessonId,
    finishedLearners:finished.size,
    learnerRate:percentage(finished.size,users.size),
    openSignals:lessonQuestions.filter(q=>q.status==="open").length,
    replayViewers,
    unfinished,
    learners: users.size,
    starts: lessonSessions.length,
    completionRate: percentage(completed.length, lessonSessions.length),
    averageWatchSeconds,
    reached50: reached(0.5),
    reached80: reached(0.8),
    reached95: reached(0.95),
    questions: lessonQuestions.filter((item) => item.kind === "question").length,
    unclearSignals: lessonQuestions.filter((item) => item.kind === "unclear").length,
    replayHotspots,

    sampleMessage: users.size < 3
      ? users.size === 0 ? "尚未有觀看資料" : "資料仍在累積"
      : null,
  };
}

export function formatWatchTime(seconds: number | null) {
  if (seconds === null) return "-";
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes}:${String(remainder).padStart(2, "0")}`;
}

export function learnerSummaries(sessions:IntelligenceSession[]){
  const rows=new Map<string,IntelligenceSession>();
  for(const session of sessions){
    const key=session.lesson_id+':'+session.user_id;
    const previous=rows.get(key);
    const time=(s:IntelligenceSession)=>Date.parse(s.last_seen_at||s.created_at||'')||0;
    const latest=previous&&time(previous)>time(session)?previous:session;
    rows.set(key,{...latest,completed_at:session.completed_at||previous?.completed_at||null,
      watch_time_seconds:(previous?.watch_time_seconds??0)+session.watch_time_seconds});
  }
  return Array.from(rows.values());
}
