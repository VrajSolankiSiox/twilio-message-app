import type {
  ProposalData,
  ProposalNumberField,
  ProposalTextField,
} from "@/lib/proposal/types";

/** RevenelX logo used on the left of the proposal header (Blue). */
export const PROPOSAL_LOGO_PATH = "/revenelx-logo.png";

export const PROPOSAL_LOGO_FALLBACK =
  "https://revenelx.com/wp-content/uploads/2025/04/RevenelX-Logo-scaled.png";

export const PROPOSAL_TITLE = "DRIVER RECRUITMENT SERVICES AGREEMENT";

/** Cursive font for typed signatures (Great Vibes, SIL OFL — see public/fonts). */
export const PROPOSAL_SIGNATURE_FONT_PATH = "/fonts/GreatVibes-Regular.ttf";
export const PROPOSAL_SIGNATURE_FONT_FAMILY = "ProposalSignature";

/** RevenelX signs every proposal; these prefill the agency side (all still editable). */
export const REVENELX_SIGNER = {
  address: "4080 McGinnis Ferry Rd., Bldg. 200, Ste 204\nAlpharetta, GA 30005",
  representative: "Sash K",
  designation: "Operations Manager",
  signature: "Sash K",
} as const;

export const PROPOSAL_TEXT_FIELDS: ProposalTextField[] = [
  "agencyName",
  "agencyWebsite",
  "effectiveDate",
  "governingState",
  "agencyAddress",
  "agencyRepresentative",
  "clientCompanyName",
  "clientAddress",
  "clientRepresentative",
  "clientEmail",
  "firstPaymentLabel",
  "firstPaymentTrigger",
  "firstPaymentDue",
  "secondPaymentLabel",
  "secondPaymentTrigger",
  "secondPaymentDue",
  "totalLabel",
  "totalNote",
  "agencyDesignation",
  "agencySignature",
  "agencySignatureDate",
  "clientDesignation",
  "clientSignature",
  "clientSignatureDate",
];

export const PROPOSAL_AMOUNT_FIELDS: ProposalNumberField[] = [
  "firstPaymentAmount",
  "secondPaymentAmount",
];

export const PROPOSAL_DAY_FIELDS: ProposalNumberField[] = [
  "paymentDueBusinessDays",
  "candidateOwnershipDays",
  "terminationNoticeDays",
];

/**
 * Blank text fields print as signature-style lines, as in the original agreement.
 * Dates are left blank here; newProposalData() fills them with today's date.
 */
export const defaultProposalData: ProposalData = {
  agencyName: "Revenel Workforce",
  agencyWebsite: "revenelworkforce.com",
  effectiveDate: "",
  governingState: "",
  agencyAddress: REVENELX_SIGNER.address,
  agencyRepresentative: REVENELX_SIGNER.representative,
  clientCompanyName: "",
  clientAddress: "",
  clientRepresentative: "",
  clientEmail: "",
  firstPaymentLabel: "First payment",
  firstPaymentTrigger: "When the recruited driver completes their first haul for the Client.",
  firstPaymentDue: "upon the driver’s completion of their first haul",
  secondPaymentLabel: "Second payment",
  secondPaymentTrigger: "During the second week of the driver’s employment.",
  secondPaymentDue: "during the second week of the driver’s employment, following the joining date",
  totalLabel: "Total per driver",
  totalNote: "Per successfully placed driver",
  firstPaymentAmount: 500,
  secondPaymentAmount: 499,
  paymentDueBusinessDays: 5,
  candidateOwnershipDays: 90,
  terminationNoticeDays: 15,
  agencyDesignation: REVENELX_SIGNER.designation,
  agencySignature: REVENELX_SIGNER.signature,
  agencySignatureDate: "",
  clientDesignation: "",
  clientSignature: "",
  clientSignatureDate: "",
};

export function cloneProposalData(data: ProposalData): ProposalData {
  return { ...data };
}

/** "December 11, 2026" — the style used for dates in the agreement. */
export function formatProposalDate(date: Date = new Date()): string {
  return date.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

/** A new proposal: RevenelX signer prefilled, effective and RevenelX signing dates = today. */
export function newProposalData(today: Date = new Date()): ProposalData {
  const date = formatProposalDate(today);
  return {
    ...defaultProposalData,
    effectiveDate: date,
    agencySignatureDate: date,
  };
}

export function proposalTotal(data: Pick<ProposalData, "firstPaymentAmount" | "secondPaymentAmount">): number {
  return Math.round((data.firstPaymentAmount + data.secondPaymentAmount) * 100) / 100;
}

/** "$999" for whole amounts, "$999.50" otherwise — matches the agreement's style. */
export function formatProposalAmount(amount: number): string {
  const whole = Number.isInteger(amount);
  return `$${amount.toLocaleString("en-US", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  })}`;
}

const ONES = [
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
  "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen",
  "seventeen", "eighteen", "nineteen",
];
const TENS = [
  "", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety",
];

function numberToWords(value: number): string {
  if (!Number.isInteger(value) || value < 0 || value > 999) return String(value);
  if (value < 20) return ONES[value]!;
  if (value < 100) {
    const tens = TENS[Math.floor(value / 10)]!;
    const rest = value % 10;
    return rest ? `${tens}-${ONES[rest]}` : tens;
  }
  const hundreds = `${ONES[Math.floor(value / 100)]} hundred`;
  const rest = value % 100;
  return rest ? `${hundreds} ${numberToWords(rest)}` : hundreds;
}

/** "five (5)", "ninety (90)" — the legal style used in the agreement. */
export function formatDays(value: number): string {
  return `${numberToWords(value)} (${value})`;
}

/** End of a Payment Terms sentence: trailing periods dropped (one is added back), blank → a line. */
export function dueClause(value: string): string {
  return value.trim().replace(/[\s.]+$/, "") || "_".repeat(24);
}

export function defaultProposalName(data: ProposalData): string {
  const client = data.clientCompanyName.trim();
  const date = data.effectiveDate.trim();
  return [client, date].filter(Boolean).join(" — ") || "Untitled proposal";
}
