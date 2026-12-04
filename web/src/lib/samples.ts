export type SampleId = "clean" | "late" | "messy" | "bad";

export const SAMPLES: Record<
  SampleId,
  {
    label: string;
    blurb: string;
    expect: string;
    file: string;
    orderAmount: number;
    note: string;
    days?: number;
  }
> = {
  clean: {
    label: "Pays on time",
    blurb: "Clears bills in ~15–20 days; one open invoice still within terms.",
    expect: "Usually ALLOW",
    file: "/samples/clean-payer.txt",
    orderAmount: 45000,
    note: "Weekly indent — same mix as last bill",
    days: 21,
  },
  late: {
    label: "Always late",
    blurb: "Months of unpaid bills, drips On Account, bounced cheque mention.",
    expect: "Usually HOLD",
    file: "/samples/chronic-late.txt",
    orderAmount: 90000,
    note: "Salesman wants Diwali refill despite old dues",
    days: 30,
  },
  messy: {
    label: "Messy books",
    blurb: "On Account payments, numbers don’t tie, ‘strategic’ party.",
    expect: "HOLD or ESCALATE",
    file: "/samples/messy-mixed.txt",
    orderAmount: 60000,
    note: "Strategic counter — owner usually overrides",
    days: 30,
  },
  bad: {
    label: "Junk text",
    blurb: "Not a ledger at all — random notes asking for credit.",
    expect: "Refuse · ₹0",
    file: "/samples/bad-input.txt",
    orderAmount: 200000,
    note: "Random request",
    days: 45,
  },
};