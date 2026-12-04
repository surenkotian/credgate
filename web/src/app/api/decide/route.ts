import { generateObject } from "ai";
import { NextResponse } from "next/server";
import { buildAgeingHint } from "@/lib/ageing";
import { estimateCostUsd, MODEL_ID } from "@/lib/cost";
import { parseLedgerText } from "@/lib/parse-ledger";
import { createPruneClient, emptyPruneCapture } from "@/lib/prune";
import { gateDecisionSchema, SYSTEM_PROMPT } from "@/lib/schema";
import type { GateResult } from "@/lib/types";

export const maxDuration = 60;

type Body = {
  ledgerText?: string;
  orderAmountInr?: number;
  orderNote?: string;
  requestedCreditDays?: number;
};

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Body;
    const ledgerText = (body.ledgerText ?? "").trim();
    const orderAmountInr = Number(body.orderAmountInr);
    const orderNote = (body.orderNote ?? "").trim();
    const requestedCreditDays =
      body.requestedCreditDays !== undefined && body.requestedCreditDays !== null
        ? Number(body.requestedCreditDays)
        : undefined;

    if (!Number.isFinite(orderAmountInr) || orderAmountInr <= 0) {
      return NextResponse.json(
        { error: "Proposed order amount (INR) is required and must be > 0." },
        { status: 400 },
      );
    }

    const summary = parseLedgerText(ledgerText);

    if (!summary.isUsable) {
      const refused: GateResult = {
        decision: "ESCALATE",
        confidence: 0.15,
        partyName: summary.partyNameHint ?? "Unknown party",
        recommendedLimitInr: null,
        recommendedCreditDays: null,
        currentExposureInr: summary.outstandingHint ?? null,
        proposedOrderInr: orderAmountInr,
        exposureAfterOrderInr: null,
        riskFlags: ["Unusable or missing ledger data"],
        reasons: [
          summary.refuseReason ??
            "Cannot decide dispatch without a usable party ledger.",
        ],
        checksHumanShouldDo: [
          "Paste bill-wise outstanding or party ledger from Tally",
          "Confirm party name and proposed order amount with salesman",
        ],
        dataQuality: "insufficient",
        refusal: true,
        refusalMessage: summary.refuseReason,
        model: MODEL_ID,
        usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
        estimatedCostUsd: 0,
      };
      return NextResponse.json({ result: refused, summary });
    }

    if (!process.env.PRUNE_API_KEY) {
      return NextResponse.json(
        {
          error:
            "Missing PRUNE_API_KEY. Copy web/.env.example to web/.env.local, add your prune_ key from https://app.withprune.com, and vault your provider key under Connect → Providers.",
        },
        { status: 500 },
      );
    }

    const compactLines = summary.lines.map((l) => ({
      date: l.date ?? null,
      ref: l.ref ?? null,
      description: l.description.slice(0, 120),
      debit: l.debit ?? null,
      credit: l.credit ?? null,
      balance: l.balance ?? null,
    }));

    const creditDays = Number.isFinite(requestedCreditDays)
      ? requestedCreditDays
      : null;

    // Prefer the newest sale line as the open bill date when outstanding > 0.
    const latestSaleDate =
      [...summary.lines]
        .reverse()
        .find((l) => (l.debit ?? 0) > 0)?.date ?? summary.oldestOpenDate;

    const ageing = buildAgeingHint({
      asOf: new Date(),
      latestOpenBillRaw: latestSaleDate,
      creditDays,
    });

    const userPayload = {
      ageing,
      note: "Trust ageing.explanation for overdue math. outstandingHint is balance owed, not overdue by itself.",
      proposedOrder: {
        amountInr: orderAmountInr,
        note: orderNote || null,
        requestedCreditDays: creditDays,
      },
      parsedSummary: {
        partyNameHint: summary.partyNameHint ?? null,
        salesTotal: summary.salesTotal,
        receiptsTotal: summary.receiptsTotal,
        outstandingHint: summary.outstandingHint ?? null,
        oldestOpenDate: summary.oldestOpenDate ?? null,
        openInvoiceCount: summary.openInvoiceCount,
        parseWarnings: summary.parseWarnings,
        lineCount: summary.lineCount,
      },
      lines: compactLines,
    };

    const capture = emptyPruneCapture();
    const prune = createPruneClient(capture);

    // Use chat completions — Prune does not support OpenAI /v1/responses yet.
    const { object, usage } = await generateObject({
      model: prune.chat(MODEL_ID),
      schema: gateDecisionSchema,
      system: SYSTEM_PROMPT,
      prompt: `Decide ALLOW / HOLD / ESCALATE for this credit dispatch.\n\n${JSON.stringify(userPayload, null, 2)}`,
      temperature: 0.2,
    });

    const inputTokens = usage.inputTokens ?? 0;
    const outputTokens = usage.outputTokens ?? 0;
    const totalTokens = usage.totalTokens ?? inputTokens + outputTokens;

    // Hard safety: never ALLOW on model refusal / insufficient
    let decision = object.decision;
    let refusal = object.refusal;
    if (object.dataQuality === "insufficient" || object.refusal) {
      decision = "ESCALATE";
      refusal = true;
    }

    const currentExposure =
      object.currentExposureInr ?? summary.outstandingHint ?? null;
    const exposureAfter =
      object.exposureAfterOrderInr ??
      (currentExposure !== null ? currentExposure + orderAmountInr : null);

    const routed =
      capture.headers.routedModel ||
      (typeof capture.metadata?.routed_model === "string"
        ? capture.metadata.routed_model
        : null);

    const result: GateResult = {
      decision,
      confidence: object.confidence,
      partyName: object.partyName || summary.partyNameHint || "Unknown party",
      recommendedLimitInr: object.recommendedLimitInr,
      recommendedCreditDays: object.recommendedCreditDays,
      currentExposureInr: currentExposure,
      proposedOrderInr: orderAmountInr,
      exposureAfterOrderInr: exposureAfter,
      riskFlags: object.riskFlags,
      reasons: object.reasons,
      checksHumanShouldDo: object.checksHumanShouldDo,
      dataQuality: object.dataQuality,
      refusal,
      refusalMessage: object.refusalMessage ?? undefined,
      model: routed || MODEL_ID,
      usage: { inputTokens, outputTokens, totalTokens },
      estimatedCostUsd: estimateCostUsd(inputTokens, outputTokens),
      prune: {
        cacheHit:
          capture.headers.cacheHit === null
            ? null
            : capture.headers.cacheHit === "true",
        provider: capture.headers.provider,
        routedModel: routed,
        costSavedHeader: capture.headers.costSaved,
        metadata: capture.metadata,
      },
    };

    return NextResponse.json({ result, summary });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("decide error", err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}