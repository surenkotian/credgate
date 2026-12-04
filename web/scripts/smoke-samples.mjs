/**
 * Run all CredGate samples against a local dev server and print a cost/accuracy table.
 *
 * Prerequisites:
 *   1. PRUNE_API_KEY in web/.env.local (and provider vaulted at app.withprune.com)
 *   2. npm run dev  (http://localhost:3000)
 *
 * Usage (from web/):
 *   node scripts/smoke-samples.mjs
 */

const BASE = process.env.CREDGATE_BASE_URL || "http://localhost:3000";

const SAMPLES = [
  {
    id: "clean",
    file: "/samples/clean-payer.txt",
    orderAmountInr: 45000,
    orderNote: "Weekly indent — same mix as last bill",
    requestedCreditDays: 21,
    expect: "ALLOW or soft ESCALATE (not hard HOLD)",
  },
  {
    id: "late",
    file: "/samples/chronic-late.txt",
    orderAmountInr: 90000,
    orderNote: "Salesman wants Diwali refill despite old dues",
    requestedCreditDays: 30,
    expect: "HOLD",
  },
  {
    id: "messy",
    file: "/samples/messy-mixed.txt",
    orderAmountInr: 60000,
    orderNote: "Strategic counter — owner usually overrides",
    requestedCreditDays: 30,
    expect: "HOLD or ESCALATE (not ALLOW)",
  },
  {
    id: "bad",
    file: "/samples/bad-input.txt",
    orderAmountInr: 200000,
    orderNote: "Random request",
    requestedCreditDays: 45,
    expect: "ESCALATE + refusal, ~$0",
  },
];

async function runOne(sample) {
  const ledgerText = await fetch(`${BASE}${sample.file}`).then((r) => {
    if (!r.ok) throw new Error(`Failed to load ${sample.file}: ${r.status}`);
    return r.text();
  });

  const res = await fetch(`${BASE}/api/decide`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ledgerText,
      orderAmountInr: sample.orderAmountInr,
      orderNote: sample.orderNote,
      requestedCreditDays: sample.requestedCreditDays,
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(`${sample.id}: ${data.error || res.status}`);
  }

  const { result } = data;
  return {
    id: sample.id,
    expect: sample.expect,
    decision: result.decision,
    refusal: result.refusal,
    confidence: result.confidence,
    dataQuality: result.dataQuality,
    inputTokens: result.usage.inputTokens,
    outputTokens: result.usage.outputTokens,
    estUsd: result.estimatedCostUsd,
    model: result.model,
    pruneCache: result.prune?.cacheHit,
    pruneProvider: result.prune?.provider,
    pruneRouted: result.prune?.routedModel,
    reason0: result.reasons?.[0] ?? "",
  };
}

async function main() {
  console.log(`CredGate smoke → ${BASE}\n`);
  const rows = [];
  for (const sample of SAMPLES) {
    process.stdout.write(`Running ${sample.id}… `);
    try {
      const row = await runOne(sample);
      rows.push(row);
      console.log(`${row.decision}${row.refusal ? " (refuse)" : ""}`);
    } catch (e) {
      console.log("FAIL");
      console.error(e instanceof Error ? e.message : e);
      process.exitCode = 1;
      return;
    }
  }

  console.log("\n| Sample | Decision | In | Out | Est USD | Prune | Expect |");
  console.log("|---|---|---:|---:|---:|---|---|");
  for (const r of rows) {
    const prune = r.pruneCache === true
      ? "cache"
      : r.pruneCache === false
        ? `live${r.pruneProvider ? "/" + r.pruneProvider : ""}`
        : r.inputTokens === 0
          ? "none"
          : "—";
    console.log(
      `| ${r.id} | ${r.decision}${r.refusal ? " refuse" : ""} | ${r.inputTokens} | ${r.outputTokens} | $${r.estUsd.toFixed(5)} | ${prune} | ${r.expect} |`,
    );
  }

  console.log("\nPaste the table into README → Cost per request.");
  console.log("First reasons:");
  for (const r of rows) {
    console.log(`- ${r.id}: ${r.reason0}`);
  }
}

main();