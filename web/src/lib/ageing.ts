/** Parse common Indian ledger date strings → Date (local). */
export function parseLedgerDate(raw?: string | null): Date | null {
  if (!raw) return null;
  const s = raw.trim();

  const mono = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (mono) {
    const dd = Number(mono[1]);
    const mm = Number(mono[2]);
    let yyyy = Number(mono[3]);
    if (yyyy < 100) yyyy += 2000;
    if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
    return new Date(yyyy, mm - 1, dd);
  }

  const named = s.match(
    /^(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{2,4})$/i,
  );
  if (named) {
    const months: Record<string, number> = {
      jan: 0,
      feb: 1,
      mar: 2,
      apr: 3,
      may: 4,
      jun: 5,
      jul: 6,
      aug: 7,
      sep: 8,
      oct: 9,
      nov: 10,
      dec: 11,
    };
    const dd = Number(named[1]);
    const mm = months[named[2].toLowerCase().slice(0, 3)];
    let yyyy = Number(named[3]);
    if (yyyy < 100) yyyy += 2000;
    return new Date(yyyy, mm, dd);
  }

  return null;
}

export function daysBetween(from: Date, to: Date): number {
  const ms = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate()) -
    Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  return Math.floor(ms / 86_400_000);
}

export type AgeingHint = {
  asOfDate: string;
  creditDays: number | null;
  latestOpenBillDate: string | null;
  daysSinceLatestOpenBill: number | null;
  withinCreditTerms: boolean | null;
  daysOverdue: number | null;
  explanation: string;
};

export function buildAgeingHint(opts: {
  asOf: Date;
  latestOpenBillRaw?: string | null;
  creditDays?: number | null;
}): AgeingHint {
  const asOfDate = opts.asOf.toISOString().slice(0, 10);
  const creditDays =
    opts.creditDays !== undefined && opts.creditDays !== null && Number.isFinite(opts.creditDays)
      ? Number(opts.creditDays)
      : null;

  const billDate = parseLedgerDate(opts.latestOpenBillRaw);
  if (!billDate) {
    return {
      asOfDate,
      creditDays,
      latestOpenBillDate: opts.latestOpenBillRaw ?? null,
      daysSinceLatestOpenBill: null,
      withinCreditTerms: null,
      daysOverdue: null,
      explanation:
        "Could not parse latest open bill date — do not invent overdue status.",
    };
  }

  const daysSince = daysBetween(billDate, opts.asOf);
  const latestOpenBillDate = `${String(billDate.getDate()).padStart(2, "0")}-${String(billDate.getMonth() + 1).padStart(2, "0")}-${billDate.getFullYear()}`;

  if (creditDays === null) {
    return {
      asOfDate,
      creditDays: null,
      latestOpenBillDate,
      daysSinceLatestOpenBill: daysSince,
      withinCreditTerms: null,
      daysOverdue: null,
      explanation: `Open bill is ${daysSince} day(s) old as of ${asOfDate}; credit days not provided so overdue is unknown.`,
    };
  }

  const daysOverdue = Math.max(0, daysSince - creditDays);
  const withinCreditTerms = daysOverdue === 0;

  return {
    asOfDate,
    creditDays,
    latestOpenBillDate,
    daysSinceLatestOpenBill: daysSince,
    withinCreditTerms,
    daysOverdue,
    explanation: withinCreditTerms
      ? `Open bill dated ${latestOpenBillDate} is ${daysSince} day(s) old with ${creditDays}-day terms → STILL WITHIN TERMS (not overdue).`
      : `Open bill dated ${latestOpenBillDate} is ${daysSince} day(s) old with ${creditDays}-day terms → ${daysOverdue} day(s) OVERDUE.`,
  };
}