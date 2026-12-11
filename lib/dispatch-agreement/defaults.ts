import type { DispatchAgreementData } from "@/lib/dispatch-agreement/types";

/** The agreement's own logo (taken from the original Word document), centred at the top. */
export const DISPATCH_AGREEMENT_LOGO_PATH = "/revenelx-dispatch-agreement-logo.png";

export const DISPATCH_AGREEMENT_TITLE = "CARRIER DISPATCH SERVICES AGREEMENT";
export const DISPATCH_AGREEMENT_SUBTITLE =
  "Independent Carrier Dispatch & Administrative Services";
/** Footer from page 2 on (page 1 has none, as in the original). */
export const DISPATCH_AGREEMENT_FOOTER =
  "REVENELX LLC  |  CARRIER DISPATCH SERVICES AGREEMENT  |  CONFIDENTIAL";
export const DISPATCH_AGREEMENT_DISPATCHER_LINE =
  "Dispatcher: Revenelx | 4080 McGinnis Ferry Rd., Bldg. 200, Ste 204, Alpharetta, GA 30005 | Phone: +1 770-353-9661";

/**
 * The original is set in Calibri, which may not be redistributed. Carlito (SIL OFL, see
 * public/fonts/Carlito-OFL.txt) has the same metrics, so lines wrap where Word wraps them.
 * Typed signatures use Great Vibes (SIL OFL, public/fonts/GreatVibes-OFL.txt).
 */
export const DISPATCH_AGREEMENT_FONT_FAMILY = "DispatchAgreementCarlito";
export const DISPATCH_AGREEMENT_SIGNATURE_FONT_FAMILY = "DispatchAgreementSignature";
export const DISPATCH_AGREEMENT_FONT_FILES = {
  regular: "/fonts/Carlito-Regular.ttf",
  bold: "/fonts/Carlito-Bold.ttf",
  italic: "/fonts/Carlito-Italic.ttf",
  signature: "/fonts/GreatVibes-Regular.ttf",
} as const;

/** Revenelx signs every agreement; these prefill the Dispatcher's signature block. */
export const REVENELX_DISPATCH_SIGNER = {
  representative: "Sash K",
  title: "Operations Manager",
  signature: "Sash K",
} as const;

/** Blank fields print as the original's underscore lines. */
export const emptyDispatchAgreementData: DispatchAgreementData = {
  effectiveDate: "",
  carrierLegalName: "",
  carrierDba: "",
  carrierUsdot: "",
  carrierMc: "",
  carrierAddress: "",
  carrierEmail: "",
  carrierPhone: "",
  feeType: "none",
  feePercent: "",
  feePerLoad: "",
  feeOther: "",
  dispatcherRepresentative: "",
  dispatcherTitle: "",
  dispatcherSignature: "",
  dispatcherSignatureDate: "",
  carrierRepresentative: "",
  carrierTitle: "",
  carrierSignature: "",
  carrierSignatureDate: "",
};

/** "December 11, 2026" */
export function formatAgreementDate(date: Date = new Date()): string {
  return date.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

/** A new agreement: Revenelx signer prefilled, effective and Revenelx signing dates = today. */
export function newDispatchAgreementData(today: Date = new Date()): DispatchAgreementData {
  const date = formatAgreementDate(today);
  return {
    ...emptyDispatchAgreementData,
    effectiveDate: date,
    dispatcherRepresentative: REVENELX_DISPATCH_SIGNER.representative,
    dispatcherTitle: REVENELX_DISPATCH_SIGNER.title,
    dispatcherSignature: REVENELX_DISPATCH_SIGNER.signature,
    dispatcherSignatureDate: date,
  };
}

/** Keeps digits and one decimal point (at most 2 decimals) while typing a fee. */
export function sanitizeFeeNumber(raw: string): string {
  const cleaned = raw.replace(/[^\d.]/g, "");
  const dot = cleaned.indexOf(".");
  if (dot === -1) return cleaned.slice(0, 9);
  const whole = cleaned.slice(0, dot).slice(0, 9);
  const decimals = cleaned.slice(dot + 1).replace(/\./g, "").slice(0, 2);
  return `${whole}.${decimals}`;
}

/** "1250.5" → "1,250.5"; blank or a lone "." → "". */
export function formatFeeNumber(value: string): string {
  const trimmed = value.trim().replace(/\.$/, "");
  if (!trimmed || trimmed === ".") return "";
  const [whole = "", decimals] = trimmed.split(".");
  const grouped = (whole.replace(/^0+(?=\d)/, "") || "0").replace(
    /\B(?=(\d{3})+(?!\d))/g,
    ","
  );
  return decimals ? `${grouped}.${decimals}` : grouped;
}

/** "Carrier Email / Phone" value: both joined by " / ", or whichever was typed. */
export function carrierContact(data: Pick<DispatchAgreementData, "carrierEmail" | "carrierPhone">): string {
  return [data.carrierEmail.trim(), data.carrierPhone.trim()].filter(Boolean).join(" / ");
}

/** Short description of the chosen fee, for the form summary. */
export function describeDispatchFee(data: DispatchAgreementData): string {
  switch (data.feeType) {
    case "percent": {
      const value = formatFeeNumber(data.feePercent);
      return value ? `${value}% of agreed gross revenue` : "% of agreed gross revenue";
    }
    case "perLoad": {
      const value = formatFeeNumber(data.feePerLoad);
      return value ? `$${value} per load` : "$ per load";
    }
    case "other":
      return data.feeOther.trim() || "Other";
    default:
      return "Not chosen (blank)";
  }
}

export function dispatchAgreementFileName(data: DispatchAgreementData): string {
  const slug = (data.carrierLegalName || data.carrierDba || data.effectiveDate)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `revenelx-carrier-dispatch-agreement-${slug || new Date().toISOString().slice(0, 10)}.pdf`;
}
