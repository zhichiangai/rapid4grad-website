export function trackQuiz(
  event: "start" | "finish" | "tool" | "signup" | "email",
) {
  try {
    if (event === "start") sessionStorage.setItem("rapidQuiz", "1");
    if (!sessionStorage.getItem("rapidQuiz")) return;
    if (event === "signup") sessionStorage.removeItem("rapidQuiz");
    void fetch("/api/quiz/event", {
      method: "POST",
      body: event,
      keepalive: true,
    }).catch(() => {});
  } catch {}
}
