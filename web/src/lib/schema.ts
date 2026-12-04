import { z } from "zod";

export const gateDecisionSchema = z.object({
  decision: z.enum(["ALLOW", "HOLD", "ESCALATE"]),
  confidence: z
    .number()
    .min(0)
    .max(1)
    .describe("How confident you are given the data quality"),
  partyName: z.string().describe("Best guess of party name from ledger"),
  recommendedLimitInr: z
    .number()
    .nullable()
    .describe("Suggested standing credit limit in INR, or null if unknown"),
  recommendedCreditDays: z
    .number()
    .int()
    .nullable()
    .describe("Suggested credit period in days, or null"),
  currentExposureInr: z
    .number()
    .nullable()
    .describe("Estimated current outstanding in INR"),
  exposureAfterOrderInr: z
    .number()
    .nullable()
    .describe("Outstanding + proposed order, if calculable"),
  riskFlags: z
    .array(z.string())
    .max(8)
    .describe("Short concrete risk flags, empty if none"),
  reasons: z
    .array(z.string())
    .min(1)
    .max(6)
    .describe("Why this decision — cite amounts/dates from the ledger"),
  checksHumanShouldDo: z
    .array(z.string())
    .max(5)
    .describe("What a human must verify before acting"),
  dataQuality: z.enum(["good", "messy", "insufficient"]),
  refusal: z
    .boolean()
    .describe("True only if data is too bad to decide — then decision must be ESCALATE"),
  refusalMessage: z
    .string()
    .nullable()
    .describe("If refusal, plain explanation; else null"),
});

export type GateDecisionAI = z.infer<typeof gateDecisionSchema>;

export const SYSTEM_PROMPT = `You are CredGate, a credit dispatch advisor for Indian B2B wholesalers/distributors who sell on udhaar (trade credit).

Your job: given a party's ledger/outstanding summary AND a proposed new credit order, decide ALLOW, HOLD, or ESCALATE.

Rules:
- You advise only. Never claim goods were blocked or shipped.
- Prefer HOLD or ESCALATE over ALLOW when data is thin or overdue risk is clear.
- ALLOW when payment behaviour looks disciplined (recent bills cleared on/near terms), one or few open invoices still within credit period, and the new order is similar to recent settled ticket sizes. Example: one open bill from yesterday under 21-day terms + history of clearing → ALLOW.
- HOLD when bills are clearly past credit period (especially 60+ days overdue), rising unpaid stack, bounced instruments, or new order would push unsafe exposure on a bad payer. Prefer HOLD over ESCALATE when overdue risk is obvious.
- ESCALATE when mixed signals, On Account mess without clear ageing, or owner/relationship override is likely — but still decide. Use refusal only when the ledger is unusable.
- CRITICAL: outstanding balance ≠ overdue. Age on ageing.oldestOpenBillDate / daysOverdue / explanation — NEVER on the newest bill alone. If daysOverdue > 0, HOLD reasons MUST name that oldest bill date and overdue days.
- If riskHints mention a bounced/returned cheque, include that in riskFlags and reasons.
- Set refusal=true ONLY when dataQuality is insufficient (junk, empty, or not parseable as accounts).
- Cite concrete INR amounts and dates from the provided summary — do not invent invoices.
- Be blunt and short. No legalese. No CredCheck-style public scraping claims. No collection scripts.
- Indian trade context: 15/21/30/45 day terms are common; 60–90+ overdue is serious for a small distributor.
- On Account receipts without bill allocation make ageing unreliable — say so in checksHumanShouldDo.`;