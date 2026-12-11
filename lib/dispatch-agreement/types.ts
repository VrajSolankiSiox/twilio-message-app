/** Which "Dispatch Fee (choose one)" box is ticked; "none" leaves all three blank. */
export type DispatchFeeType = "none" | "percent" | "perLoad" | "other";

/** Every blank of the Revenelx Carrier Dispatch Services Agreement. */
export interface DispatchAgreementData {
  effectiveDate: string;

  /** Carrier details at the top of page 1 */
  carrierLegalName: string;
  carrierDba: string;
  carrierUsdot: string;
  carrierMc: string;
  carrierAddress: string;
  carrierEmail: string;
  carrierPhone: string;

  /** Dispatch Fee (choose one) */
  feeType: DispatchFeeType;
  feePercent: string;
  feePerLoad: string;
  feeOther: string;

  /** First signature block (Revenelx, the Dispatcher) */
  dispatcherRepresentative: string;
  dispatcherTitle: string;
  dispatcherSignature: string;
  dispatcherSignatureDate: string;

  /** CARRIER signature block */
  carrierRepresentative: string;
  carrierTitle: string;
  carrierSignature: string;
  carrierSignatureDate: string;
}

export type DispatchAgreementTextField = Exclude<keyof DispatchAgreementData, "feeType">;
