export type RiskLevel = "low" | "medium" | "high";
export const plans = [
  {
    tool: 9,
    title: "縮小研究範圍",
    steps: [
      "寫下最想回答的一個問題",
      "圈出研究對象與範圍",
      "刪去一個這學期無法處理的面向",
    ],
  },
  {
    tool: 1,
    title: "整理文獻之間的關係",
    steps: [
      "挑兩篇討論同一問題的文獻",
      "各寫一句主張和依據",
      "找出兩篇看法不同或還沒回答的地方",
    ],
  },
  {
    tool: 2,
    title: "把教授的建議拆成任務",
    steps: [
      "記下老師的一句原話",
      "寫下你理解的修改方向",
      "列出一個下次要確認的問題",
    ],
  },
  {
    tool: 4,
    title: "理順研究論述",
    steps: [
      "寫一句你想讓讀者記住的重點",
      "補上一項支持它的依據",
      "指出這項依據還不能說明什麼",
    ],
  },
  {
    tool: 7,
    title: "整理本週進度",
    steps: [
      "寫下本週完成的一件事",
      "附上一段可供討論的內容",
      "排定下次討論前的小目標",
    ],
  },
];
export function calculateRiskScore(a: Record<string, string>) {
  const weights: number[] = [3, 4, 5, 6].map((i) =>
    a["q" + i] === "C" ? 2 : a["q" + i] === "B" ? 1 : 0,
  );
  const recent = ["A", "B", "C"].indexOf(a.q7);
  if (recent >= 0) weights[recent] += 2;
  const score = weights.reduce((a, b) => a + b, 0);
  const index = score
    ? recent >= 0
      ? recent
      : weights.indexOf(Math.max(...weights))
    : 4;
  const plan = plans[index];
  const riskLevel: RiskLevel =
    score >= 7 ? "high" : score >= 4 ? "medium" : "low";
  return {
    score,
    riskLevel,
    tags: [plan.title],
    plan,
    reason:
      recent >= 0
        ? "依你最近兩週最常遇到的困難，建議先處理這一項。"
        : score
          ? "根據你的回答，這一步可能最需要協助。"
          : "目前沒有明確卡點，先留下進度方便下次接續。",
  };
}
