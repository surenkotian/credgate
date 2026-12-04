/**
 * Requested model id (Prune may route cheaper when safe).
 * List-price estimate below is a fallback; prefer prune_metadata / dashboard receipt.
 */
export const MODEL_ID = "gpt-4o-mini";
export const INPUT_USD_PER_1M = 0.15;
export const OUTPUT_USD_PER_1M = 0.6;

export function estimateCostUsd(inputTokens: number, outputTokens: number): number {
  return (
    (inputTokens / 1_000_000) * INPUT_USD_PER_1M +
    (outputTokens / 1_000_000) * OUTPUT_USD_PER_1M
  );
}