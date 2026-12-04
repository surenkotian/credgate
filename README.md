# CredGate

**Should we dispatch this credit order?**

Paste a party’s Tally-style ledger / bill-wise outstanding and a proposed order amount. CredGate returns **ALLOW**, **HOLD**, or **ESCALATE** with reasons, risk flags, and what a human must still check.

Built as a CredServ founding-engineer case study (48-hour build slice).

---

## Problem and user

| | |
|---|---|
| **User** | Owner, dispatch clerk, or senior salesman at an Indian wholesaler / distributor selling on *udhaar* |
| **Problem** | Credit dispatch is gut-feel. Chronic late payers still get stock; “strategic” parties override controls; Tally credit limits are empty or ignored |
| **Cost today** | Working capital stuck in 60–90+ day dues, bad debt, owner anxiety, fights after the goods have already left |
| **Evidence** | Public forum / Reddit grievances from people in Indian trade credit (quoted below). We did not interview a named live customer in this window; these are the closest verified “voice of user” sources we used to pick the problem. |

**Not CredCheck** (no public-source diligence). **Not CredCollect** (no WhatsApp collection agents). This is a pre-dispatch gate on *your books*.

### Voice of the problem (public quotes that drove the topic)

The case study asks to talk to someone with this pain if you can. We couldn’t schedule a live party in time, so we grounded CredGate in **verbatim public complaints** from owners and operators who sell on credit:

> “how do you decide who to trust? Is it just based on gut feeling and referrals? We've been burned a few times and are looking for a better way.”  
> — [r/IndiaBusiness: Suppliers/Distributors — how do you handle the risk of udhaar?](https://www.reddit.com/r/IndiaBusiness/comments/1o96st1/suppliersdistributors_how_do_you_handle_the_risk/)

> “instead of denying credit alltogether, give small amount as credit… maximum credit you will give to one customer, this should be linked to the quantaum of sales of that particular customer.”  
> — reply in the same thread ([u/ullash](https://www.reddit.com/r/IndiaBusiness/comments/1o96st1/suppliersdistributors_how_do_you_handle_the_risk/))

> “Have seen many pharma distributors go bankrupt and shut down their businesses because of this. In some sectors there is 90 days payment system. It gets extended to a year or may be more.”  
> — [r/IndiaBusiness: wholesale / distributor credit reality](https://www.reddit.com/r/IndiaBusiness/comments/1n6et2l/this_is_reality_for_wholesale_and_distributor/)

> “Man the anxiety I feel when I give credit. Had 16 lakhs stuck last year for a month with one fellow who delayed a lot.”  
> — same thread

> “Lost 35 to 40 lakhs and my peace…” / “Happened with my father. Lost 2 cr.”  
> — same thread (cost of weak credit discipline)

> “Each outlet has a clear credit limit and payment history… Overdue customers automatically get lower limits or supply restrictions.”  
> — [r/B2BForHire: reduce credit sales in FMCG B2B distribution without killing sales](https://www.reddit.com/r/B2BForHire/comments/1w31myg/how_would_you_reduce_credit_sales_in_an_fmcg_b2b/)

**What that implies for CredGate:** the painful moment is not writing a limit in Tally once — it is **still shipping when the books already show trouble**. So the product answers one question at dispatch time: ALLOW / HOLD / ESCALATE from the party’s own ledger + this order.

Full submit steps: see [`SUBMIT.md`](./SUBMIT.md).

---

## How to run (< 5 minutes)

```bash
cd web
cp .env.example .env.local   # Windows: copy .env.example .env.local
```

1. At [app.withprune.com](https://app.withprune.com): vault your provider key (Connect → Providers) and create a `prune_` API key (Connect → API Keys).
2. Put only `PRUNE_API_KEY=prune_...` in `web/.env.local` — **not** the provider `sk-` key.
3. Then:

```bash
npm install
npm run dev
```

**Repo:** [https://github.com/surenkotian/credgate](https://github.com/surenkotian/credgate)  
**Live:** [https://credgate-smoky.vercel.app](https://credgate-smoky.vercel.app)  
**Demo recording:** [`CredGate_demo.webm`](./CredGate_demo.webm) in this repo  

Local: [http://localhost:3000](http://localhost:3000).

1. Click a sample (clean / chronic late / messy / bad), or paste your own ledger text.
2. Confirm order amount → **Run CredGate**.
3. Read decision + reasons. Confirm as a human before any real dispatch.

---

## Framework and model choices

| Choice | Why |
|---|---|
| **Next.js (App Router) + TypeScript** | One repo for UI + API, ships fast, easy to extend into a real product |
| **Vercel AI SDK (`generateObject`) + Zod** | Structured decisions (not free-form prose); schema enforces ALLOW/HOLD/ESCALATE shape |
| **[Prune](https://www.withprune.com) gateway (my product)** | I built Prune — a managed AI gateway. CredGate’s LLM calls go through it (`https://api.withprune.com/v1`) so provider keys stay vaulted, spend is controlled, and every call gets a receipt. Fits CredServ’s “keep cost low / no secrets in the repo” rule, and shows I can ship infrastructure *and* an app on it |
| **Requested model `gpt-4o-mini`** | Cheap default; Prune may route cheaper when safe — UI shows routed model + cache hit |
| **Deterministic parser first** | Refuse garbage *before* spending tokens; model sees a compact summary + lines |

---

## What we cut (on purpose)

- Tally API / ODBC sync
- Multi-party portfolio dashboard
- Auto-blocking invoices or salesman mobile app
- WhatsApp / collections workflows
- Legal notices / MSME Samadhaan filing
- Auth, multi-tenant billing, audit log DB

One party, one order, one advisory decision.

---

## Cost per request (how to measure)

LLM calls go through **Prune** ([withprune.com](https://www.withprune.com)) — **my own AI gateway product**, not a third-party I bolted on for the test. Each live decision returns token usage, a list-price estimate (`web/src/lib/cost.ts`), plus Prune signals (cache hit, provider, routed model, `prune_metadata` receipt). Prefer the Prune dashboard / receipt over list-price for “real” $ — especially after routing or cache.

Measured 2026-12-03 via `npm run smoke` (Prune → OpenAI, `gpt-4o-mini` chat completions):

| Sample | Decision | Input tokens | Output tokens | List-price est. | Prune notes |
|---|---|---:|---:|---:|---|
| Clean payer | **ALLOW** | 1514 | 121 | ~$0.00030 | live/openai |
| Chronic late | **HOLD** | 1515 | 140 | ~$0.00031 | live/openai |
| Messy | **HOLD** | 1683 | 172 | ~$0.00036 | live/openai (59d overdue on oldest open) |
| Bad input | **ESCALATE** (refuse) | 0 | 0 | ~$0 | no Prune call |

Bad / empty input is refused by the parser with **no model call**.

---

## How we tested accuracy

1. **Clean payer** — sales ₹1,76,500 / receipts ₹1,31,700 / open ₹44,800 within 21-day terms → expect **ALLOW**.
2. **Chronic late** — outstanding ₹3,35,000; oldest open **03-08-2026** ~92d overdue + bounced cheque → expect **HOLD** citing oldest bill (not Nov).
3. **Messy mixed** — stated outstanding ₹2,04,300 (not inflated sales); oldest open overdue → **HOLD** / ESCALATE, not ALLOW.
4. **Bad input** — junk → **refusal / ESCALATE**, **$0** (no model call).

**How we know it’s right:** decisions must cite amounts/dates present in the sample; parser totals should roughly match the pasted numbers; ALLOW is blocked if the model marks `refusal` or `insufficient` data.

**How we catch it being wrong:** human checklist on every result; confidence + dataQuality surfaced; never auto-dispatch; spot-check that cited invoice refs exist in the paste.

---

## Known failure modes

- OCR / WhatsApp-paste ledgers with shifted columns → wrong Dr/Cr
- On Account receipts without Agst Ref → ageing overstates overdue
- Party nicknames vs legal ledger names
- Model may still sound sure on thin data (mitigated by escalate-on-insufficient + temperature 0.2)
- Suggested limit is advisory heuristics, not a credit policy engine
- No live Tally truth — garbage in, careful refuse out

---

## Time log

| Milestone | When (IST) | Notes |
|---|---|---|
| Start | 2026-12-03 ~19:25 | Locked CredGate topic from forum grievances |
| First working E2E | 2026-12-03 ~19:45 | UI + `/api/decide` + samples; `npm run build` green |
| Prune wired | 2026-12-03 ~19:50 | `api.withprune.com` (my gateway) + smoke script |
| Smoke green | 2026-12-03 ~23:40 | ALLOW / HOLD / HOLD / refuse; first ageing pass |
| Live + README polish | 2026-12-04 ~00:20–11:40 | Vercel URL, forum quotes, first demo recording |
| Walkthrough bugfix | 2026-12-04 ~15:20–16:10 | Parser (INV refs / “bill” / outstanding narrative), age on oldest unpaid + bounce hints, rate limit on `/api/decide`, strip Prune receipt signatures from API, bad JSON → 400, drop `package.json` `type`/`main` so `npm run dev` works |
| Final | 2026-12-04 ~16:10 | Re-recorded demo (HOLD cites Aug overdue + bounce; junk shows $0; ALLOW + cost line); ready to send |

**Rough build time:** ~8–9 focused hours across Dec 3 evening–Dec 4 (self-reported).

---

## Screen recording checklist (2–3 min)

1. State user + problem in one breath.
2. Run **chronic late** → HOLD.
3. Run **bad input** → refuse.
4. Optional: paste a small edit to a sample and show the decision shift.

---

## Repo layout

```
cred_serv/
  README.md
  instructions.md
  CredServ_Founding_Engineer_Case_Study.pdf
  web/                 ← runnable app
    src/app/api/decide
    src/components/CredGateApp.tsx
    public/samples/
```
