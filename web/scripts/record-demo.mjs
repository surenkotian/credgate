/**
 * Silent ~2 min CredGate demo for Vivek (Playwright video).
 * Output: ../CredGate_demo.webm (repo root)
 */
import { chromium } from "playwright";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.join(__dirname, "..", "..", "demo-recording");
const URL = process.env.CREDGATE_URL || "https://credgate-smoky.vercel.app";

async function flashBanner(page, title, subtitle, ms = 3500) {
  await page.evaluate(
    ({ title, subtitle }) => {
      document.getElementById("credgate-demo-banner")?.remove();
      const el = document.createElement("div");
      el.id = "credgate-demo-banner";
      el.style.cssText = `
        position: fixed; inset: 0; z-index: 99999;
        display: flex; flex-direction: column; align-items: center; justify-content: center;
        background: rgba(15, 61, 76, 0.92); color: #fff; padding: 2rem; text-align: center;
        font-family: system-ui, sans-serif;
      `;
      el.innerHTML = `<div style="font-size:1.75rem;font-weight:700;max-width:40rem;line-height:1.3">${title}</div>
        <div style="margin-top:0.75rem;font-size:1.05rem;opacity:0.9;max-width:36rem;line-height:1.45">${subtitle}</div>`;
      document.body.appendChild(el);
    },
    { title, subtitle },
  );
  await page.waitForTimeout(ms);
  await page.evaluate(() => document.getElementById("credgate-demo-banner")?.remove());
}

async function runSample(page, buttonLabel, expectText, opts = {}) {
  const {
    holdMs = 12000,
    waitMs = 90000,
    scrollCost = false,
    ledgerMarker = null,
    retries = 1,
  } = opts;

  for (let attempt = 0; attempt <= retries; attempt++) {
    await page.getByRole("button", { name: new RegExp(`^${buttonLabel}`) }).click();
    if (ledgerMarker) {
      await page.locator("textarea").filter({ hasText: ledgerMarker }).waitFor({
        timeout: 15000,
      });
    } else {
      await page.waitForTimeout(1500);
    }
    // Let React commit order amount / note from the sample
    await page.waitForTimeout(400);

    await page.getByRole("button", { name: /Run CredGate/i }).click();

    const anyDecision = page.locator(
      ".decision-ALLOW, .decision-HOLD, .decision-ESCALATE",
    );
    try {
      await anyDecision.first().waitFor({ timeout: waitMs });
    } catch (err) {
      if (attempt < retries) {
        console.warn(`No decision yet for ${buttonLabel}; retrying…`);
        await page.waitForTimeout(8000);
        continue;
      }
      throw err;
    }

    const text = (await anyDecision.first().innerText()).toUpperCase();
    if (!text.includes(expectText)) {
      if (attempt < retries) {
        console.warn(
          `Expected ${expectText}, got: ${text.slice(0, 80)} — retrying…`,
        );
        await page.waitForTimeout(8000);
        continue;
      }
      console.warn(`Expected ${expectText}, got: ${text.slice(0, 80)}`);
    }

    const decision = anyDecision.filter({ hasText: expectText }).first();
    if (await decision.count()) {
      await decision.scrollIntoViewIfNeeded();
    } else {
      await anyDecision.first().scrollIntoViewIfNeeded();
    }
    await page.waitForTimeout(Math.floor(holdMs * 0.4));

    const why = page.getByRole("heading", { name: /^Why$/i });
    if (await why.count()) {
      await why.first().scrollIntoViewIfNeeded();
      await page.waitForTimeout(Math.floor(holdMs * 0.35));
    }

    if (scrollCost) {
      const cost = page
        .locator("text=/\\$0(\\.0+)?|no model call|list-price/i")
        .last();
      if (await cost.count()) {
        await cost.scrollIntoViewIfNeeded();
        await page.waitForTimeout(Math.floor(holdMs * 0.25));
      } else {
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        await page.waitForTimeout(Math.floor(holdMs * 0.25));
      }
    } else {
      await page.waitForTimeout(Math.floor(holdMs * 0.25));
    }
    return;
  }
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: OUT_DIR, size: { width: 1280, height: 720 } },
  });
  const page = await context.newPage();

  // Avoid blank white: wait for real UI before recording useful frames
  await page.goto(URL, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: /Should we dispatch/i }).waitFor();
  await page.waitForTimeout(600);

  await flashBanner(
    page,
    "CredGate — should we dispatch this credit order?",
    "Indian distributors on udhaar. Gut-feel dispatch sticks capital. Ledger + order → ALLOW / HOLD / ESCALATE. Cost shown per request.",
    5000,
  );

  await flashBanner(
    page,
    "Demo 1 — Always late",
    "Oldest bill ~Aug still open (~90+ days overdue) + bounced cheque. Expect HOLD citing those — not a newer bill.",
    4000,
  );
  await runSample(page, "Always late", "HOLD", {
    holdMs: 14000,
    ledgerMarker: "Metro Traders",
  });

  await flashBanner(
    page,
    "Demo 2 — Junk text (bad input)",
    "Not a ledger. Expect refuse / ESCALATE and $0 (no model call).",
    3500,
  );
  await runSample(page, "Junk text", "ESCALATE", {
    holdMs: 10000,
    waitMs: 20000,
    scrollCost: true,
    ledgerMarker: "this is not a ledger",
  });

  await flashBanner(
    page,
    "Demo 3 — Pays on time",
    "Clears bills; open invoice within 21-day terms. Expect ALLOW. Note cost line (~$0.0003).",
    3500,
  );
  await runSample(page, "Pays on time", "ALLOW", {
    holdMs: 12000,
    scrollCost: true,
    ledgerMarker: "Shree Ganesh Kirana",
    retries: 2,
  });

  await flashBanner(
    page,
    "CredGate · github.com/surenkotian/credgate",
    "Live: credgate-smoky.vercel.app · LLM via Prune (builder’s gateway) · README has cost table & forum evidence.",
    5000,
  );

  const videoPath = await page.video().path();
  await context.close();
  await browser.close();

  const dest = path.join(__dirname, "..", "..", "CredGate_demo.webm");
  fs.copyFileSync(videoPath, dest);
  console.log(`Saved: ${dest}`);
  console.log(`Size: ${(fs.statSync(dest).size / 1024 / 1024).toFixed(2)} MB`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});