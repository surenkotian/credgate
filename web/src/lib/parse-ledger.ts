import type { LedgerSummary, ParsedLine } from "./types";

const DATE_RE =
  /(\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{2,4})/i;
/** Invoice / voucher refs — strip before money so INV-10421 ≠ ₹10,421 */
const REF_RE =
  /\b(?:INV|SI|S\/?INV|BILL|DN|CN|REC|RH)[-/\s]*[A-Z0-9][-/A-Z0-9]*/gi;
/** Currency-like amounts (Indian commas + decimals). No bare 4+ digit IDs. */
const MONEY_RE =
  /(?:₹|Rs\.?\s*|INR\s*|Dr\.?\s*|Cr\.?\s*)?(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d{1,3}\.\d{2})(?!\d)/gi;

function parseAmount(raw: string): number | undefined {
  const cleaned = raw.replace(/[₹,\s]|Rs\.?|INR|Dr\.?|Cr\.?/gi, "");
  if (!cleaned || cleaned === "-" || cleaned === "--") return undefined;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : undefined;
}

function extractAmounts(line: string): number[] {
  const scrubbed = line
    .replace(DATE_RE, " ")
    .replace(REF_RE, " ")
    // leftover voucher fragments like "/7821" after partial strip
    .replace(/\/\d{3,6}\b/g, " ");
  return [...scrubbed.matchAll(MONEY_RE)]
    .map((m) => parseAmount(m[1] ?? m[0]))
    .filter((n): n is number => n !== undefined && n >= 1);
}

function isMetaOrNarrative(line: string): boolean {
  const lower = line.toLowerCase();
  if (
    /^(date|particulars|debit|credit|balance|vch|voucher|notes?:|party\s*:|ledger\s*:|customer\s*:|credit period|as of|from tally|proposed habit|owner says)/i.test(
      line.trim(),
    )
  ) {
    return true;
  }
  // Summary / commentary — not a voucher line
  if (
    /outstanding showing|running bal|bill-wise does not tie|credit days set|oldest bill|still saying|will clear|market slow|no bounce|current open:|pays within/i.test(
      lower,
    )
  ) {
    return true;
  }
  return false;
}

function classifyLine(trimmed: string): "sale" | "receipt" | "balance" | "skip" {
  const lower = trimmed.toLowerCase();

  const receiptHit =
    /\b(receipt|received|neft|rtgs|upi|cheque|chq|payment|on account|collect|cleared|against\s+inv|agst\s+inv|partial)\b/i.test(
      lower,
    ) || /\bcr\.?\b/.test(lower);

  // Sales cues — do NOT use bare "bill" (breaks "allocated to bill")
  const saleHit =
    /\b(sales|invoice|goods sold|despatched|dispatch|indent|debit note)\b/i.test(
      lower,
    ) ||
    /\b(inv|si)[-/]/i.test(lower) ||
    /\bdr\.?\b/.test(lower);

  if (receiptHit && !saleHit) return "receipt";
  if (receiptHit && saleHit) {
    // "NEFT against INV" / "payment … bill" → receipt wins
    return "receipt";
  }
  if (saleHit) return "sale";
  if (/balance|outstanding|owed/i.test(lower)) return "balance";
  return "skip";
}

function parseLine(raw: string): ParsedLine | null {
  const trimmed = raw.trim();
  if (!trimmed || /^[-_=]{3,}$/.test(trimmed)) return null;
  if (isMetaOrNarrative(trimmed)) return null;

  const kind = classifyLine(trimmed);
  if (kind === "skip") return null;

  const amounts = extractAmounts(trimmed);
  if (amounts.length === 0) return null;

  const date = trimmed.match(DATE_RE)?.[1];
  const ref = trimmed.match(REF_RE)?.[0];

  let debit: number | undefined;
  let credit: number | undefined;
  let balance: number | undefined;

  if (kind === "balance") {
    // Prefer last / largest as outstanding statement
    balance = amounts[amounts.length - 1];
  } else if (kind === "receipt") {
    credit = amounts[0];
    if (amounts.length >= 2) balance = amounts[amounts.length - 1];
  } else {
    // sale
    debit = amounts[0];
    if (amounts.length >= 2) balance = amounts[amounts.length - 1];
  }

  const description = trimmed
    .replace(DATE_RE, "")
    .replace(REF_RE, "")
    .replace(MONEY_RE, "")
    .replace(/\s+/g, " ")
    .trim();

  return {
    date,
    ref,
    description: description || trimmed,
    debit,
    credit,
    balance,
    raw: trimmed,
  };
}

function guessPartyName(text: string): string | undefined {
  const patterns = [
    /party\s*[:\-]\s*(.+)/i,
    /ledger\s*[:\-]\s*(.+)/i,
    /customer\s*[:\-]\s*(.+)/i,
    /account\s*[:\-]\s*(.+)/i,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m?.[1]) return m[1].trim().slice(0, 80);
  }
  return undefined;
}

function detectRiskHints(text: string): string[] {
  const hints: string[] = [];
  const bounceMention =
    /\bbounce|\bcheque?\s+(once\s+)?returned|funds insuff|insufficient funds/i.test(
      text,
    ) && !/\bno\s+bounce\b/i.test(text);
  if (bounceMention) {
    hints.push("Bounced / returned cheque mentioned in ledger notes");
  }
  if (/on account/i.test(text)) {
    hints.push("On Account receipts without clear bill allocation");
  }
  if (/oldest bill.+still open|still open.+\d+\s*months/i.test(text)) {
    hints.push("Notes say oldest bill is still open for months");
  }
  return hints;
}

/** Explicit "outstanding showing X" / "running bal … X" in narrative */
function extractStatedOutstanding(text: string): number | undefined {
  const patterns = [
    /outstanding showing\s+([\d,]+(?:\.\d{1,2})?)/i,
    /running bal(?:ance)?\s+(?:roughly|approx\.?|about)?\s*([\d,]+)/i,
    /(?:roughly|approx\.?|about)\s+([\d,]+)\s*cr\s+owed/i,
    /(?:Rs\.?|₹)\s*([\d,]+(?:\.\d{1,2})?)\s*(?:—|-|–)?\s*due/i,
    /only\s*\((?:Rs\.?|₹)\s*([\d,]+(?:\.\d{1,2})?)\)/i,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m?.[1]) {
      const n = parseAmount(m[1]);
      if (n && n >= 100) return n;
    }
  }
  return undefined;
}

export function parseLedgerText(text: string): LedgerSummary {
  const warnings: string[] = [];
  const cleaned = text.replace(/\r\n/g, "\n").trim();

  if (!cleaned) {
    return {
      lineCount: 0,
      salesTotal: 0,
      receiptsTotal: 0,
      openInvoiceCount: 0,
      lines: [],
      parseWarnings: ["Empty input"],
      riskHints: [],
      isUsable: false,
      refuseReason:
        "No ledger text provided. Paste a party ledger or outstanding bill list.",
    };
  }

  if (cleaned.length < 40) {
    return {
      lineCount: 0,
      salesTotal: 0,
      receiptsTotal: 0,
      openInvoiceCount: 0,
      lines: [],
      parseWarnings: ["Input too short"],
      riskHints: [],
      isUsable: false,
      refuseReason:
        "Input is too short to be a party ledger. Need dates, invoice refs, and amounts.",
    };
  }

  if (
    /lorem ipsum|asdfasdf|this is not a ledger|random text only/i.test(cleaned)
  ) {
    return {
      lineCount: 0,
      salesTotal: 0,
      receiptsTotal: 0,
      openInvoiceCount: 0,
      lines: [],
      parseWarnings: ["Looks like placeholder/junk text"],
      riskHints: [],
      isUsable: false,
      refuseReason:
        "This does not look like account data. Paste a real party ledger export or bill-wise outstanding.",
    };
  }

  const partyNameHint = guessPartyName(cleaned);
  const riskHints = detectRiskHints(cleaned);
  const statedOutstanding = extractStatedOutstanding(cleaned);
  const lines: ParsedLine[] = [];

  for (const raw of cleaned.split("\n")) {
    const parsed = parseLine(raw);
    if (parsed) lines.push(parsed);
  }

  if (lines.length < 1 && statedOutstanding) {
    // Narrative-only messy paste with a stated outstanding — still usable with warnings
    warnings.push(
      "Few voucher lines parsed; using stated outstanding from notes",
    );
  }

  if (lines.length < 1 && !statedOutstanding) {
    return {
      partyNameHint,
      lineCount: 0,
      salesTotal: 0,
      receiptsTotal: 0,
      openInvoiceCount: 0,
      lines: [],
      parseWarnings: ["Could not extract enough dated/amount lines", ...warnings],
      riskHints,
      isUsable: false,
      refuseReason:
        "Could not parse enough invoice/receipt lines. Export bill-wise outstanding from Tally or paste rows with date, ref, and amount.",
    };
  }

  let salesTotal = 0;
  let receiptsTotal = 0;
  let lastBalance: number | undefined;

  // Track open sales chronologically (balance 0 clears the stack).
  type OpenSale = { date?: string; ref?: string; amount: number };
  let openSales: OpenSale[] = [];

  for (const line of lines) {
    if (line.debit && line.debit > 0) {
      salesTotal += line.debit;
      openSales.push({
        date: line.date,
        ref: line.ref,
        amount: line.debit,
      });
    }
    if (line.credit && line.credit > 0) {
      receiptsTotal += line.credit;
      // FIFO reduce open stack when we see a receipt (best-effort)
      let remaining = line.credit;
      while (remaining > 0 && openSales.length > 0) {
        const head = openSales[0];
        if (head.amount <= remaining + 0.5) {
          remaining -= head.amount;
          openSales.shift();
        } else {
          head.amount -= remaining;
          remaining = 0;
        }
      }
    }
    if (line.balance === 0) {
      openSales = [];
    }
    if (line.balance !== undefined) {
      lastBalance = Math.abs(line.balance);
    }
  }

  let outstandingHint =
    statedOutstanding ??
    (lastBalance !== undefined
      ? lastBalance
      : Math.max(0, salesTotal - receiptsTotal));

  if (statedOutstanding !== undefined) {
    warnings.push(
      `Using stated outstanding ₹${statedOutstanding.toLocaleString("en-IN")} from notes`,
    );
  } else if (lastBalance === undefined) {
    warnings.push(
      "No running balance found; outstanding estimated as sales − receipts",
    );
  }

  const openInvoiceCount =
    outstandingHint > 0
      ? Math.max(1, openSales.length || (salesTotal > receiptsTotal ? 1 : 0))
      : 0;

  const oldestOpen = openSales[0];
  const newestOpen = openSales[openSales.length - 1];

  const hasAnyAmount =
    salesTotal > 0 || receiptsTotal > 0 || (outstandingHint ?? 0) > 0;
  if (!hasAnyAmount) {
    return {
      partyNameHint,
      lineCount: lines.length,
      salesTotal,
      receiptsTotal,
      outstandingHint,
      oldestOpenDate: undefined,
      newestOpenDate: undefined,
      openInvoiceCount: 0,
      lines,
      parseWarnings: warnings,
      riskHints,
      isUsable: false,
      refuseReason:
        "Parsed lines had no usable INR amounts. Check formatting (commas, ₹, Dr/Cr columns).",
    };
  }

  if (lines.some((l) => !l.date)) {
    warnings.push("Some lines missing dates — ageing may be approximate");
  }
  if (riskHints.some((h) => /On Account/i.test(h))) {
    warnings.push(
      "On Account receipts found — ageing may overstate overdue if bills were not allocated",
    );
  }

  // Prefer note-stated oldest bill date when present
  let oldestOpenDate = oldestOpen?.date;
  const noteOldest = cleaned.match(
    /oldest bill\s+((?:SI|INV)[-/\s]*[A-Z0-9/-]+)/i,
  );
  if (noteOldest) {
    const ref = noteOldest[1].replace(/\s+/g, "");
    const matchLine = lines.find(
      (l) => l.ref && l.ref.replace(/\s+/g, "").toLowerCase().includes(ref.toLowerCase().replace(/^si/i, "si")),
    );
    // Also search raw text lines for SI/7821 date
    const rawHit = cleaned
      .split("\n")
      .find((l) => new RegExp(ref.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i").test(l));
    if (rawHit) {
      const d = rawHit.match(DATE_RE)?.[1];
      if (d) oldestOpenDate = d;
    } else if (matchLine?.date) {
      oldestOpenDate = matchLine.date;
    }
  }

  return {
    partyNameHint,
    lineCount: lines.length,
    salesTotal,
    receiptsTotal,
    outstandingHint,
    oldestOpenDate: outstandingHint > 0 ? oldestOpenDate : undefined,
    newestOpenDate:
      outstandingHint > 0 ? newestOpen?.date ?? oldestOpenDate : undefined,
    openInvoiceCount,
    lines: lines.slice(0, 80),
    parseWarnings: warnings,
    riskHints,
    isUsable: true,
  };
}

export function formatInr(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(n);
}