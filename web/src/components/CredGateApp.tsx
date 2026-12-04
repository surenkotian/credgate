"use client";

import { useState } from "react";
import { formatInr } from "@/lib/parse-ledger";
import { SAMPLES, type SampleId } from "@/lib/samples";
import type { GateResult, LedgerSummary } from "@/lib/types";

type ApiOk = { result: GateResult; summary: LedgerSummary };
type ApiErr = { error: string };

function LoadingPanel() {
  return (
    <div className="flex flex-col gap-3 rounded-md border border-[var(--line)] bg-white/60 p-4">
      <div className="flex items-center gap-3">
        <span className="credgate-spinner credgate-spinner-lg" aria-hidden />
        <div>
          <p className="text-sm font-semibold text-[var(--ink)]">
            Checking this credit order…
          </p>
          <p className="text-sm text-[var(--muted)]">
            Reading the ledger and scoring whether to dispatch.
          </p>
        </div>
      </div>
      <div className="credgate-loading-bar" aria-hidden />
    </div>
  );
}

export default function CredGateApp() {
  const [ledgerText, setLedgerText] = useState("");
  const [orderAmount, setOrderAmount] = useState<string>("45000");
  const [orderNote, setOrderNote] = useState("");
  const [creditDays, setCreditDays] = useState<string>("21");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<GateResult | null>(null);
  const [summary, setSummary] = useState<LedgerSummary | null>(null);
  const [activeSample, setActiveSample] = useState<SampleId | null>(null);

  async function loadSample(id: SampleId) {
    const sample = SAMPLES[id];
    setActiveSample(id);
    setError(null);
    setResult(null);
    setSummary(null);
    const res = await fetch(sample.file);
    const text = await res.text();
    setLedgerText(text);
    setOrderAmount(String(sample.orderAmount));
    setOrderNote(sample.note);
    setCreditDays(sample.days ? String(sample.days) : "");
  }

  async function onFile(file: File | null) {
    if (!file) return;
    const text = await file.text();
    setLedgerText(text);
    setActiveSample(null);
  }

  async function decide() {
    setLoading(true);
    setError(null);
    setResult(null);
    setSummary(null);
    try {
      const res = await fetch("/api/decide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ledgerText,
          orderAmountInr: Number(orderAmount),
          orderNote,
          requestedCreditDays: creditDays ? Number(creditDays) : undefined,
        }),
      });
      const data = (await res.json()) as ApiOk & ApiErr;
      if (!res.ok) {
        setError(data.error || "Request failed");
        return;
      }
      setResult(data.result);
      setSummary(data.summary);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Network error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-8 sm:px-6 sm:py-12">
      <header className="flex flex-col gap-4 border-b border-[var(--line)] pb-6">
        <p className="text-sm font-medium tracking-wide text-[var(--brand)]">
          CredGate
        </p>
        <h1 className="max-w-3xl text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
          Should we dispatch this credit order?
        </h1>
        <p className="max-w-2xl text-base text-[var(--muted)]">
          For Indian wholesalers and distributors who sell on <em>udhaar</em>.
          Before goods leave the godown, paste that party&apos;s Tally ledger (or
          outstanding bills) and the new order amount. CredGate tells your desk
          whether to ship, hold, or ask the owner — with reasons you can check.
        </p>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-md border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-sm">
            <p className="font-semibold text-[var(--allow)]">ALLOW</p>
            <p className="text-[var(--muted)]">Safe to dispatch on credit</p>
          </div>
          <div className="rounded-md border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-sm">
            <p className="font-semibold text-[var(--hold)]">HOLD</p>
            <p className="text-[var(--muted)]">Don&apos;t ship until dues clear</p>
          </div>
          <div className="rounded-md border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-sm">
            <p className="font-semibold text-[var(--escalate)]">ESCALATE</p>
            <p className="text-[var(--muted)]">Owner / senior must decide</p>
          </div>
        </div>
      </header>

      <section className="flex flex-col gap-3">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">
            Try a demo party
          </h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            These are fake ledgers for the case study — click one, then press{" "}
            <strong className="font-medium text-[var(--ink)]">Run CredGate</strong>.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {(Object.keys(SAMPLES) as SampleId[]).map((id) => {
            const sample = SAMPLES[id];
            const active = activeSample === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => loadSample(id)}
                className={`rounded-lg border p-3 text-left transition ${
                  active
                    ? "border-[var(--brand)] bg-[var(--brand-soft)]"
                    : "border-[var(--line)] bg-[var(--panel)] hover:border-[var(--brand)]"
                }`}
              >
                <p className="text-sm font-semibold text-[var(--ink)]">
                  {sample.label}
                </p>
                <p className="mt-1 text-xs leading-snug text-[var(--muted)]">
                  {sample.blurb}
                </p>
                <p className="mt-2 text-xs font-medium text-[var(--brand)]">
                  {sample.expect}
                </p>
              </button>
            );
          })}
        </div>
        {activeSample ? (
          <p className="text-sm text-[var(--muted)]">
            Loaded <strong className="text-[var(--ink)]">{SAMPLES[activeSample].label}</strong>
            {" — "}
            {SAMPLES[activeSample].blurb} Scroll down and run.
          </p>
        ) : null}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="panel flex flex-col gap-4 rounded-lg p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">
                1. Party ledger
              </h2>
              <p className="text-xs text-[var(--muted)]">
                Outstanding bills / party ledger from Tally (or paste text)
              </p>
            </div>
            <label className="cursor-pointer text-sm text-[var(--brand)] underline-offset-2 hover:underline">
              Upload .txt / .csv
              <input
                type="file"
                accept=".txt,.csv,.tsv,text/plain"
                className="hidden"
                onChange={(e) => onFile(e.target.files?.[0] ?? null)}
              />
            </label>
          </div>
          <textarea
            value={ledgerText}
            onChange={(e) => {
              setLedgerText(e.target.value);
              setActiveSample(null);
            }}
            placeholder="Paste Tally party ledger / bill-wise outstanding here…"
            className="min-h-[280px] w-full resize-y rounded-md border border-[var(--line)] bg-white/80 p-3 font-[family-name:var(--font-mono)] text-sm leading-relaxed text-[var(--ink)]"
          />

          <div>
            <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">
              2. Proposed new order
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-sm">
                <span className="text-[var(--muted)]">Order amount (₹)</span>
                <input
                  type="number"
                  min={1}
                  value={orderAmount}
                  onChange={(e) => setOrderAmount(e.target.value)}
                  className="rounded-md border border-[var(--line)] bg-white/80 px-3 py-2"
                />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                <span className="text-[var(--muted)]">Credit days</span>
                <input
                  type="number"
                  min={0}
                  value={creditDays}
                  onChange={(e) => setCreditDays(e.target.value)}
                  className="rounded-md border border-[var(--line)] bg-white/80 px-3 py-2"
                />
              </label>
              <label className="flex flex-col gap-1 text-sm sm:col-span-2">
                <span className="text-[var(--muted)]">Order note</span>
                <input
                  type="text"
                  value={orderNote}
                  onChange={(e) => setOrderNote(e.target.value)}
                  placeholder="Weekly indent…"
                  className="rounded-md border border-[var(--line)] bg-white/80 px-3 py-2"
                />
              </label>
            </div>
          </div>

          <button
            type="button"
            disabled={loading || !ledgerText.trim()}
            onClick={decide}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-[var(--brand)] px-4 py-2.5 text-sm font-semibold text-white transition enabled:hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? (
              <>
                <span
                  className="credgate-spinner border-white/30 border-t-white"
                  aria-hidden
                />
                Checking…
              </>
            ) : (
              "3. Run CredGate"
            )}
          </button>

          {error ? (
            <p className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
              {error}
            </p>
          ) : null}
        </section>

        <section className="panel flex flex-col gap-4 rounded-lg p-4 sm:p-5">
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">
              Decision
            </h2>
            <p className="text-xs text-[var(--muted)]">
              Advisory only — a person still confirms before dispatch
            </p>
          </div>

          {!result && !loading ? (
            <div className="rounded-md border border-dashed border-[var(--line)] bg-white/40 px-4 py-6 text-sm text-[var(--muted)]">
              <p className="font-medium text-[var(--ink)]">No decision yet</p>
              <p className="mt-2">
                Pick a demo party on the left (or paste a real ledger), enter the
                order, then run. You&apos;ll get ALLOW, HOLD, or ESCALATE with
                rupee amounts and a checklist for a human.
              </p>
            </div>
          ) : null}

          {loading ? <LoadingPanel /> : null}

          {result ? (
            <div className="flex flex-col gap-4">
              <div
                className={`decision-${result.decision} rounded-md border px-4 py-3`}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-2xl font-bold tracking-tight">
                    {result.decision}
                  </p>
                  <p className="font-[family-name:var(--font-mono)] text-xs">
                    confidence {(result.confidence * 100).toFixed(0)}% ·{" "}
                    {result.dataQuality} data
                  </p>
                </div>
                <p className="mt-1 text-sm opacity-90">{result.partyName}</p>
                <p className="mt-2 text-sm opacity-90">
                  {result.decision === "ALLOW"
                    ? "Recommendation: dispatch this order on credit."
                    : result.decision === "HOLD"
                      ? "Recommendation: do not load the tempo until outstanding risk is cleared."
                      : result.refusal
                        ? "Recommendation: paste a real ledger."
                        : "Recommendation: stop and get owner / senior approval."}
                </p>
                {result.refusal && result.refusalMessage ? (
                  <p className="mt-2 text-sm font-medium">{result.refusalMessage}</p>
                ) : null}
              </div>

              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-[var(--muted)]">Already owed</dt>
                  <dd className="font-medium">
                    {formatInr(result.currentExposureInr)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--muted)]">This order</dt>
                  <dd className="font-medium">
                    {formatInr(result.proposedOrderInr)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--muted)]">If we ship</dt>
                  <dd className="font-medium">
                    {formatInr(result.exposureAfterOrderInr)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--muted)]">Suggested limit / days</dt>
                  <dd className="font-medium">
                    {formatInr(result.recommendedLimitInr)}
                    {result.recommendedCreditDays != null
                      ? ` · ${result.recommendedCreditDays}d`
                      : ""}
                  </dd>
                </div>
              </dl>

              {result.riskFlags.length > 0 ? (
                <div>
                  <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                    Risk flags
                  </h3>
                  <ul className="list-disc space-y-1 pl-5 text-sm">
                    {result.riskFlags.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <div>
                <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                  Why
                </h3>
                <ul className="list-disc space-y-1 pl-5 text-sm">
                  {result.reasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              </div>

              {result.checksHumanShouldDo.length > 0 ? (
                <div>
                  <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                    Human must check
                  </h3>
                  <ul className="list-disc space-y-1 pl-5 text-sm">
                    {result.checksHumanShouldDo.map((c) => (
                      <li key={c}>{c}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <p className="border-t border-[var(--line)] pt-3 font-[family-name:var(--font-mono)] text-xs text-[var(--muted)]">
                {result.model} · {result.usage.totalTokens} tokens (
                {result.usage.inputTokens} in / {result.usage.outputTokens} out) · ~
                ${result.estimatedCostUsd.toFixed(5)} list-price est.
                {result.prune
                  ? ` · via Prune${
                      result.prune.cacheHit === true
                        ? " (cache hit)"
                        : result.prune.cacheHit === false
                          ? " (live)"
                          : ""
                    }${result.prune.provider ? ` · ${result.prune.provider}` : ""}${
                      result.prune.costSavedHeader
                        ? ` · saved ${result.prune.costSavedHeader}`
                        : ""
                    }`
                  : result.refusal
                    ? " · no model call · $0"
                    : ""}
              </p>

              {summary ? (
                <details className="text-sm">
                  <summary className="cursor-pointer text-[var(--muted)]">
                    Parser summary ({summary.lineCount} lines)
                  </summary>
                  <ul className="mt-2 space-y-1 font-[family-name:var(--font-mono)] text-xs text-[var(--muted)]">
                    <li>Sales total: {formatInr(summary.salesTotal)}</li>
                    <li>Receipts total: {formatInr(summary.receiptsTotal)}</li>
                    <li>Outstanding hint: {formatInr(summary.outstandingHint)}</li>
                    <li>
                      Open bills: {summary.openInvoiceCount}
                      {summary.oldestOpenDate
                        ? ` · oldest ${summary.oldestOpenDate}`
                        : ""}
                    </li>
                    {summary.parseWarnings.map((w) => (
                      <li key={w}>⚠ {w}</li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </div>
          ) : null}
        </section>
      </div>

      <footer className="border-t border-[var(--line)] pt-4 text-xs text-[var(--muted)]">
        Advisory only. Does not block Tally or dispatch systems. No real customer
        data in samples. LLM calls via{" "}
        <a
          href="https://www.withprune.com"
          className="underline underline-offset-2 hover:text-[var(--ink)]"
          target="_blank"
          rel="noreferrer"
        >
          Prune
        </a>{" "}
        (my AI gateway). CredServ founding-engineer case study slice.
      </footer>
    </main>
  );
}