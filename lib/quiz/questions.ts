export type QuizOptionValue = "A" | "B" | "C" | "D";

export interface QuizOption {
  value: QuizOptionValue;
  label: string;
}

export interface QuizQuestion {
  id: `q${number}`;
  question: string;
  options: QuizOption[];
}

export const QUIZ_QUESTIONS: QuizQuestion[] = [
  [
    "你目前的學位與年級是？",
    "碩士一年級",
    "碩士二年級",
    "碩士三年級以上",
    "博士班或在職專班",
  ],
  [
    "你的研究進行到哪裡了？",
    "探索題目",
    "閱讀文獻與規劃方法",
    "蒐集、創作或分析資料",
    "撰寫或修改論文",
  ],
  [
    "你知道下一步要完成什麼嗎？",
    "知道，也有具體計畫",
    "有方向，難以排順序",
    "還不知道從何開始",
    "目前不適用",
  ],
  [
    "讀完文獻後，能整理出自己的看法嗎？",
    "能連結到自己的問題",
    "能摘要，難以比較",
    "讀完仍抓不到重點",
    "還沒開始讀文獻",
  ],
  [
    "與教授討論後，你知道怎麼修改嗎？",
    "通常很清楚",
    "有些建議不確定怎麼做",
    "經常不知道老師要什麼",
    "還沒開始討論",
  ],
  [
    "你能清楚說明自己的研究嗎？",
    "可以說清楚主張與依據",
    "有想法但組織困難",
    "不知道怎麼寫或報告",
    "尚未進入這個階段",
  ],
  [
    "最近兩週，你最常卡在哪裡？",
    "排不出下一步",
    "文獻太多，整理不完",
    "不知道怎麼回應教授",
    "目前進展順利或不適用",
  ],
].map(([question, ...labels], i) => ({
  id: ("q" + (i + 1)) as QuizQuestion["id"],
  question,
  options: labels.map((label, j) => ({
    label,
    value: "ABCD"[j] as QuizOptionValue,
  })),
}));
