import test from "node:test";
import assert from "node:assert/strict";
import { calculateRiskScore } from "../lib/quiz/scorer";
import { platformRules } from "../lib/prompt-builder/prompt-pack-builder";
test("degree, stage and N/A carry no risk", () => {
  for (const q1 of "ABCD")
    for (const q2 of "ABCD")
      assert.equal(
        calculateRiskScore({
          q1,
          q2,
          q3: "A",
          q4: "D",
          q5: "D",
          q6: "D",
          q7: "D",
        }).score,
        0,
      );
});
test("platform instructions differ", () =>
  assert.equal(
    new Set(
      (["chatgpt", "gemini", "claude", "grok"] as const).map(platformRules),
    ).size,
    4,
  ));
