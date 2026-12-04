import { generateObject } from "ai";
import { NextResponse } from "next/server";
import { buildAgeingHint } from "@/lib/ageing";
import { estimateCostUsd, MODEL_ID } from "@/lib/cost";
import { parseLedgerText } from "@/lib/parse-ledger";
import { createPruneClient, emptyPruneCapture } from "@/lib/prune";
import { clientKey, rateLimit } from "@/lib/rate-limit";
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
  const limited = rateLimit(clientKey(req), 20, 60_000);
  if (!limited.ok) {
    return NextResponse.json(
      { error: `Too many requests. Retry in ${limited.retryAfterSec}s.` },
      {
        status: 429,
        headers: { "Retry-After": String(limited.retryAfterSec) },
      },
    );
  }

  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body. Send { ledgerText, orderAmountInr, ... }." },
      { status: 400 },
    );
  }

  try {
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

    const ageing = buildAgeingHint({
      asOf: new Date(),
      oldestOpenBillRaw: summary.oldestOpenDate,
      newestOpenBillRaw: summary.newestOpenDate,
      creditDays,
    });

    const userPayload = {
      ageing,
      riskHints: summary.riskHints,
      note: "Age on oldestOpenBillDate / daysOverdue. Include bounced-cheque riskHints in HOLD reasons. outstandingHint is balance owed, not overdue by itself.",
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
        newestOpenDate: summary.newestOpenDate ?? null,
        openInvoiceCount: summary.openInvoiceCount,
        parseWarnings: summary.parseWarnings,
        lineCount: summary.lineCount,
      },
      lines: compactLines,
    };

    const capture = emptyPruneCapture();
    const prune = createPruneClient(capture);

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

    // Merge parser risk hints into flags if model omitted them
    const riskFlags = [...object.riskFlags];
    for (const hint of summary.riskHints) {
      if (!riskFlags.some((f) => f.toLowerCase().includes(hint.slice(0, 12).toLowerCase()))) {
        riskFlags.push(hint);
      }
    }

    const result: GateResult = {
      decision,
      confidence: object.confidence,
      partyName: object.partyName || summary.partyNameHint || "Unknown party",
      recommendedLimitInr: object.recommendedLimitInr,
      recommendedCreditDays: object.recommendedCreditDays,
      currentExposureInr: currentExposure,
      proposedOrderInr: orderAmountInr,
      exposureAfterOrderInr: exposureAfter,
      riskFlags: riskFlags.slice(0, 8),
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
      },
    };

    return NextResponse.json({ result, summary });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("decide error", err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}