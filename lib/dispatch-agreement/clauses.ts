/**
 * Sections 1–8 of the Revenelx Carrier Dispatch Services Agreement, word for word.
 *
 * Each clause is kept as the lines of the original Word document. Word fills a line greedily;
 * react-pdf balances lines and squeezes spaces, so left to itself it wraps some clauses
 * differently. With Carlito (Calibri's metrics) every line below fits the page exactly as in
 * Word, so the PDF breaks at the same words. A line ending in "-" continues the hyphenated
 * word on the next line (e.g. "Carrier-" / "approved"). If a clause is ever reworded, copy its
 * new line breaks from the updated Word document.
 */
export interface DispatchAgreementClause {
  title: string;
  lines: string[];
  /** Section 7 starts page 2 in the original. */
  pageBreakBefore?: boolean;
}

export const DISPATCH_AGREEMENT_CLAUSES: DispatchAgreementClause[] = [
  {
    title: "1. Appointment and Scope",
    lines: [
      "Carrier appoints Revenelx LLC (“Dispatcher”) as its non-exclusive independent dispatch and administrative agent.",
      "Dispatcher acts only for the identified Carrier, not as a motor carrier or freight broker. Carrier retains final authority to",
      "approve each load, rate and material term and remains solely responsible for transportation. No minimum freight,",
      "revenue, rates, or profitability is guaranteed.",
    ],
  },
  {
    title: "2. Permitted Services and Restrictions",
    lines: [
      "Dispatcher may monitor load boards; communicate with authorized brokers as Carrier’s disclosed agent; relay Carrier-",
      "approved rates and instructions; coordinate appointments, status updates, broker setup, BOL/POD collection, and",
      "accessorial follow-up. Dispatcher may not solicit shippers as an intermediary, independently negotiate freight rates,",
      "accept loads without Carrier approval and available equipment, allocate or reassign freight among carriers, double-",
      "broker, use another entity’s operating authority, or receive broker/shipper/factoring freight proceeds. If an activity",
      "requires broker authority, it must stop until lawfully restructured.",
    ],
  },
  {
    title: "3. Load Authorization",
    lines: [
      "Before acceptance, Carrier must identify available equipment/driver, approve the broker, rate, commodity, weight, route,",
      "timing and special requirements. Dispatcher may communicate Carrier’s approval but cannot substitute another carrier. If",
      "Carrier cannot perform, Dispatcher will notify Carrier and the broker; replacement arrangements are the broker’s",
      "responsibility.",
    ],
  },
  {
    title: "4. Carrier Compliance and Risk",
    lines: [
      "Carrier shall maintain valid operating authority, insurance meeting legal and broker requirements, permits, qualified",
      "drivers, HOS/ELD and drug/alcohol compliance, safe equipment and cargo security. Carrier bears all freight operations,",
      "claims, accidents, taxes, payroll, vehicle and operating expenses. Carrier shall promptly report lapses in authority or",
      "insurance, accidents, claims, safety events and suspected fraud. Dispatcher may suspend service for nonpayment, fraud,",
      "unlawful activity or material compliance concerns.",
    ],
  },
  {
    title: "5. Fees and Payment",
    lines: [
      "Carrier pays Dispatcher directly under the completed Commercial Terms below; brokers, shippers and factors shall not",
      "pay Dispatcher. Dispatcher invoices according to the agreed fee-earning event. Payment is due 7 days after invoice;",
      "invoice disputes must be raised within 7 days. For undisputed nonpayment, Dispatcher may suspend service after 2 days’",
      "written notice and seek lawful collection costs. No fee is due for an unperformed cancelled load unless expressly agreed",
      "below.",
    ],
  },
  {
    title: "6. Confidentiality and Non-Circumvention",
    lines: [
      "Each party shall protect non-public business, pricing, account and credential information. Confidentiality continues for 1",
      "year after termination (longer for protected trade secrets). During the agreement and for 12 months after, Carrier shall",
      "not intentionally bypass Dispatcher solely to avoid fees on documented broker opportunities introduced by Dispatcher;",
      "pre-existing broker relationships and independent business remain unrestricted.",
    ],
  },
  {
    title: "7. Indemnity and Liability",
    pageBreakBefore: true,
    lines: [
      "Carrier shall indemnify Dispatcher against third-party losses and reasonable legal expenses arising from Carrier’s",
      "operations, violations, inaccurate information, insurance/authority lapses or unauthorized freight transfers, except to the",
      "extent caused by Dispatcher’s own gross negligence, willful misconduct or unlawful conduct. Neither party is liable to the",
      "other for indirect or consequential damages, except where law prohibits exclusion. Except for fraud, willful misconduct,",
      "confidentiality breaches, third-party indemnity and non-excludable liability, Dispatcher’s aggregate liability is limited to",
      "dispatch fees Carrier paid in the preceding 6 months.",
    ],
  },
  {
    title: "8. Termination and General Terms",
    lines: [
      "Either party may terminate on 7 days’ (one week’s) written notice. Material breach may be terminated if not cured within",
      "30 days of notice; immediate suspension is permitted for fraud, nonpayment or serious compliance risk. Accrued fees",
      "survive termination. Dispatcher is an independent contractor. Georgia law governs, subject to controlling federal law;",
      "parties will first attempt good-faith resolution. Electronic signatures and written amendments are permitted. This",
      "document and its Commercial Terms constitute the entire agreement. Notices shall be sent to the parties’ stated contact",
      "details.",
    ],
  },
];
