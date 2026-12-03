/** Editable values of the Driver Recruitment Services Agreement proposal. */
export interface ProposalData {
  /** Agreement (agencyWebsite is also shown on the right of the header) */
  agencyName: string;
  agencyWebsite: string;
  effectiveDate: string;
  governingState: string;

  /** Recruitment agency party */
  agencyAddress: string;
  agencyRepresentative: string;

  /** Client / trucking carrier party */
  clientCompanyName: string;
  clientAddress: string;
  clientRepresentative: string;
  clientEmail: string;

  /** Payment table rows (milestone + trigger) and Payment Terms a/b ("becomes due …") */
  firstPaymentLabel: string;
  firstPaymentTrigger: string;
  firstPaymentDue: string;
  secondPaymentLabel: string;
  secondPaymentTrigger: string;
  secondPaymentDue: string;
  totalLabel: string;
  totalNote: string;

  /** Fees and terms (USD and days) */
  firstPaymentAmount: number;
  secondPaymentAmount: number;
  paymentDueBusinessDays: number;
  candidateOwnershipDays: number;
  terminationNoticeDays: number;

  /** Acceptance and signatures */
  agencyDesignation: string;
  agencySignature: string;
  agencySignatureDate: string;
  clientDesignation: string;
  clientSignature: string;
  clientSignatureDate: string;
}

export type ProposalTextField = {
  [K in keyof ProposalData]: ProposalData[K] extends string ? K : never;
}[keyof ProposalData];

export type ProposalNumberField = {
  [K in keyof ProposalData]: ProposalData[K] extends number ? K : never;
}[keyof ProposalData];

export interface SavedProposal {
  id: string;
  name: string;
  data: ProposalData;
  createdAt: string;
  updatedAt: string;
}
