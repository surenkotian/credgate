export type Decision = "ALLOW" | "HOLD" | "ESCALATE";

export type ParsedLine = {
  date?: string;
  ref?: string;
  description: string;
  debit?: number;
  credit?: number;
  balance?: number;
  raw: string;
};

export type LedgerSummary = {
  partyNameHint?: string;
  lineCount: number;
  salesTotal: number;
  receiptsTotal: number;
  outstandingHint?: number;
  oldestOpenDate?: string;
  newestOpenDate?: string;
  openInvoiceCount: number;
  lines: ParsedLine[];
  parseWarnings: string[];
  riskHints: string[];
  isUsable: boolean;
  refuseReason?: string;
};

export type OrderInput = {
  amountInr: number;
  note?: string;
  requestedCreditDays?: number;
};

export type GateResult = {
  decision: Decision;
  confidence: number;
  partyName: string;
  recommendedLimitInr: number | null;
  recommendedCreditDays: number | null;
  currentExposureInr: number | null;
  proposedOrderInr: number;
  exposureAfterOrderInr: number | null;
  riskFlags: string[];
  reasons: string[];
  checksHumanShouldDo: string[];
  dataQuality: "good" | "messy" | "insufficient";
  refusal: boolean;
  refusalMessage?: string;
  model: string;
  usage: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
  estimatedCostUsd: number;
  /** Safe Prune signals only — no receipt signatures */
  prune?: {
    cacheHit: boolean | null;
    provider: string | null;
    routedModel: string | null;
    costSavedHeader: string | null;
  };
};