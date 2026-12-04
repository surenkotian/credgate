/**
 * Silent ~2–3 min CredGate demo for Vivek (Playwright video).
 * Output: ../CredGate_demo.webm (repo root)
 */
import { chromium } from "playwright";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.join(__dirname, "..", "..", "demo-recording");
const URL = process.env.CREDGATE_URL || "https://credgate-smoky.vercel.app";

async function flashBanner(page, title, subtitle, ms = 4000) {
  await page.evaluate(
    ({ title, subtitle }) => {
      const old = document.getElementById("credgate-demo-banner");
      if (old) old.remove();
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
  await page.evaluate(() => {
    document.getElementById("credgate-demo-banner")?.remove();
  });
}

async function runSample(page, buttonLabel, expectText, holdMs = 14000, waitMs = 60000) {
  await page.getByRole("button", { name: new RegExp(`^${buttonLabel}`) }).click();
  await page.waitForTimeout(2500); // let ledger fill be visible
  await page.getByRole("button", { name: /Run CredGate/i }).scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  await page.getByRole("button", { name: /Run CredGate/i }).click();

  const decision = page
    .locator(".decision-ALLOW, .decision-HOLD, .decision-ESCALATE")
    .filter({ hasText: expectText })
    .first();
  await decision.waitFor({ timeout: waitMs });
  await decision.scrollIntoViewIfNeeded();
  await page.waitForTimeout(Math.floor(holdMs * 0.55));

  // Show Why / risk section if present
  const why = page.getByRole("heading", { name: /^Why$/i });
  if (await why.count()) {
    await why.first().scrollIntoViewIfNeeded();
    await page.waitForTimeout(Math.floor(holdMs * 0.45));
  } else {
    await page.waitForTimeout(Math.floor(holdMs * 0.45));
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

  await page.goto(URL, { waitUntil: "networkidle" });
  await page.waitForTimeout(2000);

  await flashBanner(
    page,
    "CredGate — should we dispatch this credit order?",
    "For Indian distributors selling on udhaar. Gut-feel credit dispatch sticks working capital. Paste a party ledger + new order → ALLOW, HOLD, or ESCALATE.",
    8000,
  );

  // Let viewer see the landing UI
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.waitForTimeout(4000);
  await page.evaluate(() => window.scrollTo({ top: 280, behavior: "smooth" }));
  await page.waitForTimeout(3000);

  await flashBanner(
    page,
    "Demo 1 — Always late (realistic bad payer)",
    "Months of unpaid bills + On Account drips. Expect HOLD: do not load the tempo.",
    5000,
  );
  await runSample(page, "Always late", "HOLD", 16000);

  await flashBanner(
    page,
    "Demo 2 — Junk text (bad input)",
    "Not a ledger at all. Expect refuse / ESCALATE with ₹0 model cost — no confident fake answer.",
    5000,
  );
  await runSample(page, "Junk text", "ESCALATE", 12000, 20000);

  await flashBanner(
    page,
    "Demo 3 — Pays on time (clean payer)",
    "Recent settlements; open bill still within credit days. Expect ALLOW.",
    5000,
  );
  await runSample(page, "Pays on time", "ALLOW", 16000);

  await flashBanner(
    page,
    "CredGate · credgate-smoky.vercel.app",
    "Advisory only. LLM via Prune (builder’s AI gateway). README: forum evidence, cost/token table, cuts, failure modes.",
    7000,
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