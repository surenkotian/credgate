# Submit to Vivek — final checklist

**Due:** Saturday 5 Dec 2026, **6:00pm**  
**Send:** live link (or repo) + screen recording + README

Repo: **https://github.com/surenkotian/credgate**  
Live app: **https://credgate-smoky.vercel.app**  
README: **https://github.com/surenkotian/credgate/blob/main/README.md**

---

## Before you hit send

### Must do (you)

- [x] **Screen recording (auto-generated, silent + title cards)**  
  File: `CredGate_demo.webm` (and `.mp4` if conversion succeeded) in the repo root  
  Covers: problem slide → Always late HOLD → Junk refuse → Pays on time ALLOW  
  Re-record anytime: `cd web && npm run record-demo`
- [ ] **Confirm live URL works** in an incognito window (hard refresh)  
- [ ] **Confirm `.env` is NOT in what you share** (zip/GitHub) — only `PRUNE_API_KEY` stays on Vercel / your machine  
- [ ] Glance at **time log** in README — change hours if your real time differs  

### Already done (repo / product)

- [x] Working product (CredGate) — not CredCheck / CredCollect  
- [x] End-to-end AI core (ALLOW / HOLD / ESCALATE)  
- [x] Realistic + messy + bad inputs  
- [x] Runnable link under 5 minutes (Vercel)  
- [x] README: user/problem/cost, how to run, stack+why, cuts, measured cost+tokens, accuracy, failure modes, time log  
- [x] Forum quotes as customer-voice evidence  
- [x] Prune called out as **your** gateway product  
- [x] Secrets not documented for commit (`.gitignore` has `.env`)  

### Package to send Vivek

1. **Link:** https://credgate-smoky.vercel.app  
2. **README:** attach `README.md` or point him at the repo root README  
3. **Recording:** attach `CredGate_demo.webm` (upload to Drive/Loom if email rejects webm)

Optional: GitHub repo of `cred_serv` (exclude `web/node_modules`, `web/.next`, `web/.env`).

### Do not send

- `web/.env` / any `prune_` or `sk-` key  
- `instructions.md` (your private agent notes + Vivek email draft)  
- Real customer ledgers  

---

## Suggested message to Vivek

> Hi Vivek — CredGate submission for the founding engineer build test.  
>  
> **Repo / README:** https://github.com/surenkotian/credgate  
> **Live:** https://credgate-smoky.vercel.app  
> **Recording:** CredGate_demo.webm in the repo (or attach)  
>  
> CredGate is a pre-dispatch credit gate for Indian distributors on udhaar (ALLOW / HOLD / ESCALATE from party ledger + order). LLM calls go through Prune (my AI gateway). Happy to walk through live inputs on the call.