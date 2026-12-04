import type { LedgerSummary, ParsedLine } from "./types";

const DATE_RE =
  /(\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{2,4})/i;
const REF_RE =
  /\b(?:INV|SI|S\/?INV|BILL|DN|CN|REC)[-/]?\s*[A-Z0-9/-]+/i;
/** Currency-like amounts only (avoid eating date fragments). */
const MONEY_RE =
  /(?:₹|Rs\.?\s*|INR\s*)?(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d{4,}(?:\.\d{1,2})?|\d{1,3}\.\d{2})\b/gi;

function parseAmount(raw: string): number | undefined {
  const cleaned = raw.replace(/[₹,\s]|Rs\.?|INR/gi, "");
  if (!cleaned || cleaned === "-" || cleaned === "--") return undefined;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : undefined;
}

function extractAmounts(line: string): number[] {
  // Strip dates/refs first so 01-10-2025 does not become 1, 10, 2025.
  const scrubbed = line.replace(DATE_RE, " ").replace(REF_RE, " ");
  const matches = [...scrubbed.matchAll(MONEY_RE)]
    .map((m) => parseAmount(m[1] ?? m[0]))
    .filter((n): n is number => n !== undefined && n >= 1);
  return matches;
}

function parseLine(raw: string): ParsedLine | null {
  const trimmed = raw.trim();
  if (!trimmed || /^[-_=]{3,}$/.test(trimmed)) return null;
  if (/^(date|particulars|debit|credit|balance|vch|voucher|notes:)/i.test(trimmed)) {
    return null;
  }
  if (/^party\s*:|^ledger\s*:|^customer\s*:|^credit period/i.test(trimmed)) {
    return null;
  }

  const amounts = extractAmounts(trimmed);
  if (amounts.length === 0) return null;

  const date = trimmed.match(DATE_RE)?.[1];
  const ref = trimmed.match(REF_RE)?.[0];

  let debit: number | undefined;
  let credit: number | undefined;
  let balance: number | undefined;

  const lower = trimmed.toLowerCase();
  const isSale =
    /sales|invoice|\binv[-/]|si[-/]|bill|debit note|goods sold|despatch|dispatch|indent/i.test(
      lower,
    );
  const isReceipt =
    /receipt|received|neft|rtgs|upi|cheque|chq|payment|credit note|\bcn[-/]|on account|collect|cleared/i.test(
      lower,
    );

  if (amounts.length >= 3) {
    // debit, credit, balance — empty cells often collapse; prefer last as balance
    debit = amounts[0];
    credit = amounts[1];
    balance = amounts[amounts.length - 1];
  } else if (amounts.length === 2) {
    if (isReceipt && !isSale) {
      credit = amounts[0];
      balance = amounts[1];
    } else if (isSale && !isReceipt) {
      debit = amounts[0];
      balance = amounts[1];
    } else if (isReceipt) {
      credit = amounts[0];
      balance = amounts[1];
    } else {
      debit = amounts[0];
      balance = amounts[1];
    }
  } else {
    if (isReceipt && !isSale) credit = amounts[0];
    else if (isSale) debit = amounts[0];
    else balance = amounts[0];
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
      isUsable: false,
      refuseReason:
        "This does not look like account data. Paste a real party ledger export or bill-wise outstanding.",
    };
  }

  const partyNameHint = guessPartyName(cleaned);
  const lines: ParsedLine[] = [];

  for (const raw of cleaned.split("\n")) {
    const parsed = parseLine(raw);
    if (parsed) lines.push(parsed);
  }

  if (lines.length < 2) {
    return {
      partyNameHint,
      lineCount: lines.length,
      salesTotal: 0,
      receiptsTotal: 0,
      openInvoiceCount: 0,
      lines,
      parseWarnings: [
        "Could not extract enough dated/amount lines",
        ...warnings,
      ],
      isUsable: false,
      refuseReason:
        "Could not parse enough invoice/receipt lines. Export bill-wise outstanding from Tally or paste rows with date, ref, and amount.",
    };
  }

  let salesTotal = 0;
  let receiptsTotal = 0;
  let lastBalance: number | undefined;
  let oldestSaleDate: string | undefined;

  for (const line of lines) {
    if (line.debit && line.debit > 0) {
      salesTotal += line.debit;
      if (line.date && !oldestSaleDate) oldestSaleDate = line.date;
    }
    if (line.credit && line.credit > 0) {
      receiptsTotal += line.credit;
    }
    if (line.balance !== undefined) {
      lastBalance = Math.abs(line.balance);
    }
  }

  // Prefer last running balance; else sales − receipts.
  let outstandingHint =
    lastBalance !== undefined
      ? lastBalance
      : Math.max(0, salesTotal - receiptsTotal);

  if (lastBalance === undefined) {
    warnings.push(
      "No running balance found; outstanding estimated as sales − receipts",
    );
  }

  // Approx open bills from running balance resets (0 = cleared).
  let openInvoiceCount = 0;
  if (outstandingHint > 0) {
    let open = 0;
    for (const line of lines) {
      if ((line.debit ?? 0) > 0) open += 1;
      if (line.balance === 0) open = 0;
    }
    const saleLines = lines.filter((l) => (l.debit ?? 0) > 0);
    const lastSale = [...saleLines].reverse()[0];
    if (lastSale && Math.abs((lastSale.debit ?? 0) - outstandingHint) < 1) {
      openInvoiceCount = 1;
    } else {
      openInvoiceCount = Math.max(1, open);
    }
  }

  const hasAnyAmount = salesTotal > 0 || receiptsTotal > 0 || outstandingHint > 0;
  if (!hasAnyAmount) {
    return {
      partyNameHint,
      lineCount: lines.length,
      salesTotal,
      receiptsTotal,
      outstandingHint,
      oldestOpenDate: oldestSaleDate,
      openInvoiceCount,
      lines,
      parseWarnings: warnings,
      isUsable: false,
      refuseReason:
        "Parsed lines had no usable INR amounts. Check formatting (commas, ₹, Dr/Cr columns).",
    };
  }

  if (lines.some((l) => !l.date)) {
    warnings.push("Some lines missing dates — ageing may be approximate");
  }
  if (lines.some((l) => /on account/i.test(l.description + l.raw))) {
    warnings.push(
      "On Account receipts found — ageing may overstate overdue if bills were not allocated",
    );
  }

  return {
    partyNameHint,
    lineCount: lines.length,
    salesTotal,
    receiptsTotal,
    outstandingHint,
    oldestOpenDate: outstandingHint > 0 ? oldestSaleDate : undefined,
    openInvoiceCount,
    lines: lines.slice(0, 80),
    parseWarnings: warnings,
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