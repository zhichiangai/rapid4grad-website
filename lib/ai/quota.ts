import type { Json } from "@/types/database";

export class AuditServiceError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = "AuditServiceError";
    this.code = code;
    this.status = status;
  }
}

function getTokenCount(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  return 0;
}

export function extractUsageTokens(usage: unknown) {
  const record =
    typeof usage === "object" && usage !== null
      ? (usage as Record<string, Json | undefined>)
      : {};

  const inputTokens = getTokenCount(
    record.inputTokens ?? record.promptTokens ?? record.totalInputTokens,
  );
  const outputTokens = getTokenCount(
    record.outputTokens ?? record.completionTokens ?? record.totalOutputTokens,
  );

  return { inputTokens, outputTokens };
}

export function estimateCostCents({
  inputTokens,
  outputTokens,
  inputCostPer1k,
  outputCostPer1k,
}: {
  inputTokens: number;
  outputTokens: number;
  inputCostPer1k: number;
  outputCostPer1k: number;
}) {
  return Math.ceil(
    (inputTokens / 1000) * inputCostPer1k +
      (outputTokens / 1000) * outputCostPer1k,
  );
}
