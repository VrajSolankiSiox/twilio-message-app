"use client";

import { useState } from "react";
import {
  DISPATCH_AGREEMENT_LOGO_PATH,
  describeDispatchFee,
  dispatchAgreementFileName,
  formatAgreementDate,
  formatFeeNumber,
  newDispatchAgreementData,
  sanitizeFeeNumber,
} from "@/lib/dispatch-agreement/defaults";
import type {
  DispatchAgreementData,
  DispatchAgreementTextField,
  DispatchFeeType,
} from "@/lib/dispatch-agreement/types";
import { APP_INPUT, APP_LABEL, APP_SECTION_LG, APP_SECTION_TITLE } from "@/lib/app-layout";
import "./dispatch-agreement/dispatch-agreement.css";

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={APP_SECTION_LG}>
      <h2 className={`${description ? "mb-1" : "mb-4"} ${APP_SECTION_TITLE}`}>{title}</h2>
      {description && <p className="mb-4 text-sm text-zinc-500">{description}</p>}
      {children}
    </section>
  );
}

function TextField({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  maxLength = 120,
  hint,
  inputClassName = "",
  action,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: "text" | "email" | "tel";
  maxLength?: number;
  hint?: string;
  inputClassName?: string;
  /** Small one-click fill shown at the right of the label, e.g. "Today". */
  action?: { label: string; onClick: () => void } | null;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label className={APP_LABEL}>{label}</label>
        {action && (
          <button
            type="button"
            onClick={action.onClick}
            className="mb-1.5 shrink-0 text-xs font-semibold text-brand transition-colors hover:text-brand-hover"
          >
            {action.label}
          </button>
        )}
      </div>
      <input
        type={type}
        value={value}
        maxLength={maxLength}
        onChange={(event) => onChange(event.target.value)}
        className={`${APP_INPUT} ${inputClassName}`}
        placeholder={placeholder}
      />
      {hint && <p className="mt-1 text-xs text-zinc-400">{hint}</p>}
    </div>
  );
}

const FEE_OPTIONS: {
  type: DispatchFeeType;
  title: string;
  description: string;
}[] = [
  {
    type: "percent",
    title: "% of agreed gross revenue",
    description: "A percentage of each load’s gross.",
  },
  { type: "perLoad", title: "$ per load", description: "A flat fee for every load." },
  { type: "other", title: "Other", description: "Any other agreed arrangement." },
  {
    type: "none",
    title: "Leave blank",
    description: "All three boxes print empty, to tick by hand.",
  },
];

async function renderDispatchAgreementPdf(data: DispatchAgreementData): Promise<Blob> {
  const [{ pdf }, { default: DispatchAgreementDocument, registerDispatchAgreementFonts }] =
    await Promise.all([
      import("@react-pdf/renderer"),
      import("@/components/dispatch-agreement/DispatchAgreementDocument"),
    ]);
  const origin = window.location.origin;
  registerDispatchAgreementFonts(origin);
  return pdf(
    <DispatchAgreementDocument
      data={data}
      logoSrc={`${origin}${DISPATCH_AGREEMENT_LOGO_PATH}`}
    />
  ).toBlob();
}

export default function DispatchAgreementGenerator() {
  const [form, setForm] = useState<DispatchAgreementData>(() => newDispatchAgreementData());
  const [generating, setGenerating] = useState<"download" | "preview" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const setText = (key: DispatchAgreementTextField) => (value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const setFeeType = (feeType: DispatchFeeType) =>
    setForm((prev) => (prev.feeType === feeType ? prev : { ...prev, feeType }));

  const today = (key: DispatchAgreementTextField) => ({
    label: "Today",
    onClick: () => setText(key)(formatAgreementDate()),
  });

  /** "Use name": type the representative's name as the signature. */
  const signAs = (
    representative: "dispatcherRepresentative" | "carrierRepresentative",
    signature: "dispatcherSignature" | "carrierSignature"
  ) =>
    form[representative].trim() && form[representative].trim() !== form[signature].trim()
      ? {
          label: "Use name",
          onClick: () => setText(signature)(form[representative].trim().slice(0, 40)),
        }
      : null;

  const handleReset = () => {
    if (!window.confirm("Clear the carrier’s details and start a new agreement?")) return;
    setForm(newDispatchAgreementData());
    setError(null);
  };

  const handleGenerate = async () => {
    setGenerating("download");
    setError(null);
    try {
      const blob = await renderDispatchAgreementPdf(form);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = dispatchAgreementFileName(form);
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setError("Failed to generate the PDF. Please try again.");
    } finally {
      setGenerating(null);
    }
  };

  const handlePreview = async () => {
    // Open the tab during the click so popup blockers allow it, then load the PDF into it.
    const previewWindow = window.open("", "_blank");
    setGenerating("preview");
    setError(null);
    try {
      const blob = await renderDispatchAgreementPdf(form);
      const url = URL.createObjectURL(blob);
      if (previewWindow) {
        previewWindow.location.href = url;
      } else {
        window.open(url, "_blank");
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      previewWindow?.close();
      setError("Failed to generate the preview. Please try again.");
    } finally {
      setGenerating(null);
    }
  };

  const feeInput = (type: DispatchFeeType) => {
    if (type === "percent") {
      return (
        <div className="relative">
          <input
            type="text"
            inputMode="decimal"
            aria-label="Percentage of agreed gross revenue"
            value={form.feePercent}
            onFocus={() => setFeeType("percent")}
            onChange={(event) => {
              setFeeType("percent");
              setText("feePercent")(sanitizeFeeNumber(event.target.value));
            }}
            className={`${APP_INPUT} pr-9`}
            placeholder="e.g. 8"
          />
          <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-sm text-zinc-400">
            %
          </span>
        </div>
      );
    }
    if (type === "perLoad") {
      return (
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-sm text-zinc-400">
            $
          </span>
          <input
            type="text"
            inputMode="decimal"
            aria-label="Fee per load in dollars"
            value={form.feePerLoad}
            onFocus={() => setFeeType("perLoad")}
            onChange={(event) => {
              setFeeType("perLoad");
              setText("feePerLoad")(sanitizeFeeNumber(event.target.value.replace(/,/g, "")));
            }}
            className={`${APP_INPUT} pl-8`}
            placeholder="e.g. 150"
          />
        </div>
      );
    }
    if (type === "other") {
      return (
        <input
          type="text"
          aria-label="Other dispatch fee"
          value={form.feeOther}
          maxLength={60}
          onFocus={() => setFeeType("other")}
          onChange={(event) => {
            setFeeType("other");
            setText("feeOther")(event.target.value);
          }}
          className={APP_INPUT}
          placeholder="e.g. $500 per week"
        />
      );
    }
    return null;
  };

  const feePreview =
    form.feeType === "percent"
      ? `☑ ${formatFeeNumber(form.feePercent) || "______"}% of agreed gross revenue`
      : form.feeType === "perLoad"
        ? `☑ $${formatFeeNumber(form.feePerLoad) || "_______"} per load`
        : form.feeType === "other"
          ? `☑ Other: ${form.feeOther.trim() || "__________"}`
          : "All three boxes unticked, with blank lines";

  return (
    <div className="space-y-6">
      <header className="border-b border-border pb-6">
        <p className="max-w-2xl text-sm leading-relaxed text-zinc-500">
          Fill in the carrier’s details to generate the Revenelx Carrier Dispatch Services
          Agreement as a PDF. Every blank in the agreement has a field below. Leave a field
          empty to print its blank line, for the carrier to fill in by hand.
        </p>
      </header>

      <Section title="Agreement">
        <div className="max-w-sm">
          <TextField
            label="Effective date"
            value={form.effectiveDate}
            onChange={setText("effectiveDate")}
            placeholder="e.g. December 11, 2026"
            action={today("effectiveDate")}
          />
        </div>
      </Section>

      <Section
        title="Carrier"
        description="Printed at the top of page 1, under the Revenelx dispatcher line."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Carrier legal name"
            value={form.carrierLegalName}
            onChange={setText("carrierLegalName")}
          />
          <TextField label="DBA" value={form.carrierDba} onChange={setText("carrierDba")} />
          <TextField
            label="USDOT #"
            value={form.carrierUsdot}
            onChange={setText("carrierUsdot")}
            maxLength={20}
          />
          <TextField
            label="MC #"
            value={form.carrierMc}
            onChange={setText("carrierMc")}
            maxLength={20}
          />
          <div className="sm:col-span-2">
            <TextField
              label="Address"
              value={form.carrierAddress}
              onChange={setText("carrierAddress")}
              maxLength={160}
              placeholder="Street, city, state ZIP"
            />
          </div>
          <TextField
            label="Email"
            type="email"
            value={form.carrierEmail}
            onChange={setText("carrierEmail")}
          />
          <TextField
            label="Phone"
            type="tel"
            value={form.carrierPhone}
            onChange={setText("carrierPhone")}
            maxLength={30}
            hint="Email and phone print together on the “Carrier Email / Phone” line."
          />
        </div>
      </Section>

      <Section
        title="Dispatch Fee"
        description="Choose one. The chosen box is ticked and its blank filled in."
      >
        <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Dispatch fee">
          {FEE_OPTIONS.map((option) => {
            const selected = form.feeType === option.type;
            return (
              <div
                key={option.type}
                className={`rounded-xl border p-4 transition-colors ${
                  selected
                    ? "border-brand bg-brand-muted/60 ring-2 ring-brand/15"
                    : "border-border bg-white hover:border-brand/40"
                }`}
              >
                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="radio"
                    name="dispatch-fee"
                    checked={selected}
                    onChange={() => setFeeType(option.type)}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-brand"
                  />
                  <span>
                    <span className="block text-sm font-medium text-foreground">
                      {option.title}
                    </span>
                    <span className="block text-xs text-zinc-500">{option.description}</span>
                  </span>
                </label>
                {option.type !== "none" && <div className="mt-3">{feeInput(option.type)}</div>}
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-xs text-zinc-400">Prints as: {feePreview}</p>
      </Section>

      <Section
        title="Signatures"
        description="A typed signature prints in a handwritten style on the signature line. Leave it empty to sign by hand."
      >
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
              Dispatcher — Revenelx
            </p>
            <TextField
              label="Authorized representative"
              value={form.dispatcherRepresentative}
              onChange={setText("dispatcherRepresentative")}
            />
            <TextField
              label="Title"
              value={form.dispatcherTitle}
              onChange={setText("dispatcherTitle")}
            />
            <TextField
              label="Signature"
              value={form.dispatcherSignature}
              onChange={setText("dispatcherSignature")}
              maxLength={40}
              placeholder="Leave empty to sign by hand"
              inputClassName="dispatch-signature-input"
              action={signAs("dispatcherRepresentative", "dispatcherSignature")}
            />
            <TextField
              label="Date"
              value={form.dispatcherSignatureDate}
              onChange={setText("dispatcherSignatureDate")}
              action={today("dispatcherSignatureDate")}
            />
          </div>
          <div className="space-y-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
              Carrier
            </p>
            <TextField
              label="Authorized representative"
              value={form.carrierRepresentative}
              onChange={setText("carrierRepresentative")}
            />
            <TextField
              label="Title"
              value={form.carrierTitle}
              onChange={setText("carrierTitle")}
              placeholder="e.g. Owner"
            />
            <TextField
              label="Signature"
              value={form.carrierSignature}
              onChange={setText("carrierSignature")}
              maxLength={40}
              placeholder="Leave empty to sign by hand"
              inputClassName="dispatch-signature-input"
              action={signAs("carrierRepresentative", "carrierSignature")}
            />
            <TextField
              label="Date"
              value={form.carrierSignatureDate}
              onChange={setText("carrierSignatureDate")}
              action={today("carrierSignatureDate")}
            />
          </div>
        </div>
      </Section>

      <div className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="min-w-0">
          <p className="text-sm text-zinc-500">Carrier dispatch agreement</p>
          <p className="truncate text-lg font-semibold text-foreground">
            {form.carrierLegalName.trim() || "No carrier yet"}
          </p>
          <p className="truncate text-sm text-zinc-500">
            Dispatch fee: {describeDispatchFee(form)}
          </p>
        </div>
        <div className="flex shrink-0 flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={handleReset}
            className="rounded-xl border border-border px-5 py-2.5 text-sm font-medium text-zinc-600 transition-colors hover:bg-brand-muted"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={handlePreview}
            disabled={generating !== null}
            className="rounded-xl border border-brand bg-white px-5 py-2.5 text-sm font-semibold text-brand transition-colors hover:bg-brand-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            {generating === "preview" ? "Opening..." : "Preview"}
          </button>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating !== null}
            className="rounded-xl bg-brand px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {generating === "download" ? "Generating..." : "Generate PDF"}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}
    </div>
  );
}
