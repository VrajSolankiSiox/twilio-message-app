"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  PROPOSAL_LOGO_FALLBACK,
  PROPOSAL_LOGO_PATH,
  PROPOSAL_SIGNATURE_FONT_PATH,
  cloneProposalData,
  defaultProposalData,
  defaultProposalName,
  dueClause,
  formatDays,
  formatProposalAmount,
  newProposalData,
  proposalTotal,
} from "@/lib/proposal/defaults";
import "./proposal/proposal-signature.css";
import type {
  ProposalData,
  ProposalNumberField,
  ProposalTextField,
  SavedProposal,
} from "@/lib/proposal/types";
import { APP_INPUT, APP_LABEL, APP_SECTION_LG, APP_SECTION_TITLE } from "@/lib/app-layout";
import { apiFetch } from "@/lib/api-client";
import {
  PROPOSAL_ROUTES,
  proposalDetailIdFromPath,
  proposalViewFromPath,
} from "@/lib/proposal-navigation";

const MAX_AMOUNT = 1_000_000;
const MAX_DAYS = 365;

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
  rows,
  hint,
  inputClassName = "",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: "text" | "email";
  rows?: number;
  hint?: string;
  inputClassName?: string;
}) {
  return (
    <div>
      <label className={APP_LABEL}>{label}</label>
      {rows ? (
        <textarea
          value={value}
          rows={rows}
          maxLength={2000}
          onChange={(event) => onChange(event.target.value)}
          className={`${APP_INPUT} resize-none`}
          placeholder={placeholder}
        />
      ) : (
        <input
          type={type}
          value={value}
          maxLength={2000}
          onChange={(event) => onChange(event.target.value)}
          className={`${APP_INPUT} ${inputClassName}`}
          placeholder={placeholder}
        />
      )}
      {hint && <p className="mt-1 text-xs text-zinc-400">{hint}</p>}
    </div>
  );
}

/**
 * Number input that keeps the typed text while focused (so "", "5." or "0.5" can be
 * typed freely) and commits a clamped number to the form.
 */
function NumberField({
  label,
  value,
  onChange,
  max,
  integer = false,
  prefix,
  hint,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  max: number;
  integer?: boolean;
  prefix?: string;
  hint?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  const commit = (raw: string) => {
    if (raw.trim() === "") return;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    const whole = integer ? Math.trunc(parsed) : Math.round(parsed * 100) / 100;
    onChange(Math.min(max, Math.max(0, whole)));
  };

  return (
    <div>
      <label className={APP_LABEL}>{label}</label>
      <div className="relative">
        {prefix && (
          <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-sm text-zinc-400">
            {prefix}
          </span>
        )}
        <input
          type="number"
          inputMode={integer ? "numeric" : "decimal"}
          min={0}
          max={max}
          step={integer ? 1 : 0.01}
          value={draft ?? String(value)}
          onChange={(event) => {
            setDraft(event.target.value);
            commit(event.target.value);
          }}
          onBlur={() => setDraft(null)}
          className={`${APP_INPUT} ${prefix ? "pl-8" : ""}`}
        />
      </div>
      {hint && <p className="mt-1 text-xs text-zinc-400">{hint}</p>}
    </div>
  );
}

function formatUpdatedAt(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

function fileSlug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

async function resolveLogoSrc(): Promise<string> {
  const localLogo = `${window.location.origin}${PROPOSAL_LOGO_PATH}`;
  try {
    const res = await fetch(localLogo, { method: "HEAD" });
    return res.ok ? localLogo : PROPOSAL_LOGO_FALLBACK;
  } catch {
    return PROPOSAL_LOGO_FALLBACK;
  }
}

async function renderProposalPdf(data: ProposalData): Promise<Blob> {
  const [{ pdf }, { default: ProposalDocument, registerProposalFonts }, logoSrc] =
    await Promise.all([
      import("@react-pdf/renderer"),
      import("@/components/proposal/ProposalDocument"),
      resolveLogoSrc(),
    ]);
  registerProposalFonts(`${window.location.origin}${PROPOSAL_SIGNATURE_FONT_PATH}`);
  return pdf(<ProposalDocument data={data} logoSrc={logoSrc} />).toBlob();
}

export default function ProposalGenerator({ canDelete }: { canDelete: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const view = proposalViewFromPath(pathname);
  const detailId = proposalDetailIdFromPath(pathname);
  const [form, setForm] = useState<ProposalData>(() => newProposalData());
  const [savedProposals, setSavedProposals] = useState<SavedProposal[]>([]);
  const [selectedProposalId, setSelectedProposalId] = useState<string | null>(null);
  const [savedName, setSavedName] = useState("");
  const [savedSnapshot, setSavedSnapshot] = useState<ProposalData | null>(null);
  const [loadingSaved, setLoadingSaved] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [generating, setGenerating] = useState<"download" | "preview" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const initializedPath = useRef<string | null>(null);

  const total = proposalTotal(form);

  useEffect(() => {
    let cancelled = false;
    apiFetch("/api/proposals")
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.error || "Failed to load saved proposals");
        }
        if (!cancelled) setSavedProposals(result.proposals ?? []);
      })
      .catch((loadError) => {
        if (!cancelled) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Failed to load saved proposals"
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingSaved(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (initializedPath.current === pathname) return;
    initializedPath.current = pathname;
    if (view !== "create") return;
    setSelectedProposalId(null);
    setSavedName("");
    setSavedSnapshot(null);
    setForm(newProposalData());
    setError(null);
    setSuccess(null);
  }, [pathname, view]);

  useEffect(() => {
    if (
      view === "detail" &&
      detailId &&
      !loadingSaved &&
      selectedProposalId !== detailId
    ) {
      const proposal = savedProposals.find((item) => item.id === detailId);
      if (!proposal) return;
      const data = { ...defaultProposalData, ...proposal.data };
      setSelectedProposalId(proposal.id);
      setSavedName(proposal.name);
      setSavedSnapshot(cloneProposalData(data));
      setForm(data);
      setError(null);
      setSuccess(null);
    }
  }, [detailId, loadingSaved, savedProposals, selectedProposalId, view]);

  const setText = (key: ProposalTextField) => (value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const setNumber = (key: ProposalNumberField) => (value: number) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const startNewProposal = () => {
    setSelectedProposalId(null);
    setSavedName("");
    setSavedSnapshot(null);
    setForm(newProposalData());
    setError(null);
    setSuccess(null);
    router.push(PROPOSAL_ROUTES.new);
  };

  const handleReset = () => {
    setForm(
      selectedProposalId && savedSnapshot
        ? cloneProposalData(savedSnapshot)
        : newProposalData()
    );
    setSuccess(null);
  };

  const handleSave = async () => {
    const name = savedName.trim() || defaultProposalName(form);
    setSaving(true);
    setError(null);
    setSuccess(null);

    try {
      const response = await apiFetch(
        selectedProposalId
          ? `/api/proposals/${selectedProposalId}`
          : "/api/proposals",
        {
          method: selectedProposalId ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, data: form }),
        }
      );
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Failed to save proposal");
      }

      const proposal = result.proposal as SavedProposal;
      setSelectedProposalId(proposal.id);
      setSavedName(proposal.name);
      setSavedSnapshot(cloneProposalData(proposal.data));
      setSavedProposals((current) => [
        proposal,
        ...current.filter((item) => item.id !== proposal.id),
      ]);
      setSuccess(
        selectedProposalId ? "Proposal changes saved." : "Proposal saved."
      );
      router.push(PROPOSAL_ROUTES.list);
    } catch (saveError) {
      setError(
        saveError instanceof Error ? saveError.message : "Failed to save proposal"
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (proposal: SavedProposal) => {
    if (
      !window.confirm(
        `Delete "${proposal.name}"? This saved proposal cannot be recovered.`
      )
    ) {
      return;
    }

    setDeletingId(proposal.id);
    setError(null);
    try {
      const response = await apiFetch(`/api/proposals/${proposal.id}`, {
        method: "DELETE",
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Failed to delete proposal");
      }
      setSavedProposals((current) =>
        current.filter((item) => item.id !== proposal.id)
      );
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "Failed to delete proposal"
      );
    } finally {
      setDeletingId(null);
    }
  };

  const handleGenerate = async () => {
    setGenerating("download");
    setError(null);
    try {
      const blob = await renderProposalPdf(form);
      const name =
        fileSlug(form.clientCompanyName) ||
        fileSlug(form.effectiveDate) ||
        new Date().toISOString().slice(0, 10);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `revenel-workforce-agreement-${name}.pdf`;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setError("Failed to generate PDF. Please try again.");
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
      const blob = await renderProposalPdf(form);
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

  if (view === "list") {
    return (
      <div className="space-y-6">
        <header className="flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="max-w-lg text-sm leading-relaxed text-zinc-500">
              Driver Recruitment Services Agreements for RevenelX Blue. Open a saved
              proposal to update it, or add a new one for another carrier.
            </p>
            {!loadingSaved && savedProposals.length > 0 && (
              <p className="mt-2 text-xs font-medium text-zinc-400">
                {savedProposals.length} saved proposal
                {savedProposals.length === 1 ? "" : "s"}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={startNewProposal}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-hover"
          >
            <span className="text-lg leading-none" aria-hidden>+</span>
            Add proposal
          </button>
        </header>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {loadingSaved ? (
          <div className="space-y-3">
            {[1, 2, 3].map((item) => (
              <div
                key={item}
                className="h-24 animate-pulse rounded-xl border border-border bg-brand-muted/30"
              />
            ))}
          </div>
        ) : savedProposals.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-surface px-6 py-12 text-center">
            <h2 className="text-base font-semibold text-foreground">
              No saved proposals yet
            </h2>
            <p className="mt-1 text-sm text-zinc-500">
              Add your first proposal, fill in the carrier and fee details, then
              generate the agreement PDF.
            </p>
            <button
              type="button"
              onClick={startNewProposal}
              className="mt-5 rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover"
            >
              Add proposal
            </button>
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
            <div className="divide-y divide-border">
              {savedProposals.map((proposal) => (
                <div
                  key={proposal.id}
                  className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                >
                  <div className="min-w-0">
                    <h2 className="truncate text-sm font-semibold text-foreground">
                      {proposal.name}
                    </h2>
                    <p className="mt-1 truncate text-sm text-zinc-500">
                      {proposal.data.clientCompanyName || "No carrier yet"}
                      {proposal.data.effectiveDate
                        ? ` · Effective ${proposal.data.effectiveDate}`
                        : ""}
                    </p>
                    <p className="mt-1 text-xs text-zinc-400">
                      Updated {formatUpdatedAt(proposal.updatedAt)} ·{" "}
                      {formatProposalAmount(proposalTotal(proposal.data))} per driver
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => handleDelete(proposal)}
                        disabled={deletingId === proposal.id}
                        className="inline-flex items-center justify-center rounded-xl border border-red-200 px-4 py-2 text-sm font-semibold text-red-600 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {deletingId === proposal.id ? "Deleting..." : "Delete"}
                      </button>
                    )}
                    <Link
                      href={PROPOSAL_ROUTES.detail(proposal.id)}
                      className="inline-flex items-center justify-center rounded-xl border border-brand px-4 py-2 text-sm font-semibold text-brand transition-colors hover:bg-brand-muted"
                    >
                      Edit
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (view === "detail" && loadingSaved) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-64 animate-pulse rounded-lg bg-brand-muted" />
        <div className="h-48 animate-pulse rounded-2xl bg-brand-muted/40" />
      </div>
    );
  }

  if (
    view === "detail" &&
    !savedProposals.some((proposal) => proposal.id === detailId)
  ) {
    return (
      <div className="rounded-2xl border border-border bg-surface p-8 text-center shadow-sm">
        <h2 className="text-lg font-semibold text-foreground">Proposal not found</h2>
        <p className="mt-2 text-sm text-zinc-500">
          This proposal may have been removed.
        </p>
        <Link
          href={PROPOSAL_ROUTES.list}
          className="mt-5 inline-flex rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-hover"
        >
          Back to saved proposals
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="space-y-4 border-b border-border pb-6">
        <nav className="flex items-center gap-2 text-sm" aria-label="Breadcrumb">
          <Link
            href={PROPOSAL_ROUTES.list}
            className="font-medium text-zinc-500 transition-colors hover:text-brand"
          >
            Saved proposals
          </Link>
          <span className="text-zinc-300" aria-hidden>/</span>
          <span className="truncate font-medium text-foreground">
            {view === "create" ? "Add proposal" : savedName || "Edit proposal"}
          </span>
        </nav>
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
            {view === "create" ? "Add proposal" : "Edit proposal"}
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Every blank, amount and day count in the agreement is editable here. Leave
            a field empty to print a blank signing line, as in the original agreement.
          </p>
        </div>
      </header>

      <Section title="Configuration">
        <div className="max-w-lg">
          <label className={APP_LABEL}>Proposal name</label>
          <input
            type="text"
            value={savedName}
            maxLength={120}
            onChange={(event) => setSavedName(event.target.value)}
            className={APP_INPUT}
            placeholder={defaultProposalName(form)}
          />
        </div>
      </Section>

      <Section title="Agreement">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Recruitment agency name"
            value={form.agencyName}
            onChange={setText("agencyName")}
          />
          <TextField
            label="Agency website"
            value={form.agencyWebsite}
            onChange={setText("agencyWebsite")}
            hint="Shown on the right of the header, opposite the RevenelX logo, and in the agency box."
          />
          <TextField
            label="Effective date"
            value={form.effectiveDate}
            onChange={setText("effectiveDate")}
            placeholder="e.g. December 3, 2026"
            hint="Today's date on a new proposal."
          />
          <TextField
            label="Governing law — State of"
            value={form.governingState}
            onChange={setText("governingState")}
            placeholder="e.g. Georgia"
          />
        </div>
      </Section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section
          title="Recruitment Agency"
          description="Prefilled for RevenelX on every new proposal. Edit if needed."
        >
          <div className="space-y-4">
            <TextField
              label="Address"
              rows={2}
              value={form.agencyAddress}
              onChange={setText("agencyAddress")}
            />
            <TextField
              label="Authorized representative"
              value={form.agencyRepresentative}
              onChange={setText("agencyRepresentative")}
            />
          </div>
        </Section>

        <Section title="Client / Trucking Carrier">
          <div className="space-y-4">
            <TextField
              label="Company name"
              value={form.clientCompanyName}
              onChange={setText("clientCompanyName")}
            />
            <TextField
              label="Address"
              rows={2}
              value={form.clientAddress}
              onChange={setText("clientAddress")}
            />
            <TextField
              label="Authorized representative"
              value={form.clientRepresentative}
              onChange={setText("clientRepresentative")}
            />
            <TextField
              label="Email"
              type="email"
              value={form.clientEmail}
              onChange={setText("clientEmail")}
            />
          </div>
        </Section>
      </div>

      <Section
        title="Recruitment Fee & Payment Table"
        description="Each box is one row of the payment table. Amounts also fill the fee sentence, Payment Terms and section 4."
      >
        <div className="space-y-4">
          {(
            [
              {
                row: "Row 1",
                label: "firstPaymentLabel",
                amount: "firstPaymentAmount",
                trigger: "firstPaymentTrigger",
                due: "firstPaymentDue",
                termsLead: "a. The first payment of",
              },
              {
                row: "Row 2",
                label: "secondPaymentLabel",
                amount: "secondPaymentAmount",
                trigger: "secondPaymentTrigger",
                due: "secondPaymentDue",
                termsLead: "b. The remaining",
              },
            ] as const
          ).map((item) => (
            <div
              key={item.row}
              className="rounded-xl border border-border bg-brand-muted/20 p-4"
            >
              <p className="mb-3 text-sm font-medium text-foreground">{item.row}</p>
              <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_11rem]">
                <TextField
                  label="Payment milestone"
                  value={form[item.label]}
                  onChange={setText(item.label)}
                />
                <NumberField
                  label="Amount"
                  prefix="$"
                  max={MAX_AMOUNT}
                  value={form[item.amount]}
                  onChange={setNumber(item.amount)}
                />
                <div className="sm:col-span-2">
                  <TextField
                    label="Payment trigger"
                    value={form[item.trigger]}
                    onChange={setText(item.trigger)}
                  />
                </div>
                <div className="sm:col-span-2">
                  <TextField
                    label="Payment Terms — becomes due…"
                    value={form[item.due]}
                    onChange={setText(item.due)}
                    hint={`Prints as “${item.termsLead} ${formatProposalAmount(form[item.amount])} becomes due ${dueClause(form[item.due])}.”`}
                  />
                </div>
              </div>
            </div>
          ))}

          <div className="rounded-xl border border-border bg-brand-muted/20 p-4">
            <p className="mb-3 text-sm font-medium text-foreground">Total row</p>
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_11rem]">
              <TextField
                label="Payment milestone"
                value={form.totalLabel}
                onChange={setText("totalLabel")}
              />
              <div>
                <p className={APP_LABEL}>Amount</p>
                <p className="flex h-[42px] items-center rounded-xl border border-dashed border-border bg-white px-4 text-sm font-semibold text-foreground">
                  {formatProposalAmount(total)}
                </p>
                <p className="mt-1 text-xs text-zinc-400">Row 1 + Row 2.</p>
              </div>
              <div className="sm:col-span-2">
                <TextField
                  label="Payment trigger"
                  value={form.totalNote}
                  onChange={setText("totalNote")}
                />
              </div>
            </div>
          </div>
        </div>
      </Section>

      <Section
        title="Terms"
        description="Day counts print in words and figures, e.g. “five (5)”."
      >
        <div className="grid gap-4 sm:grid-cols-3">
          <NumberField
            label="Payment due (business days)"
            integer
            max={MAX_DAYS}
            value={form.paymentDueBusinessDays}
            onChange={setNumber("paymentDueBusinessDays")}
            hint={`Prints as “${formatDays(form.paymentDueBusinessDays)}”.`}
          />
          <NumberField
            label="Candidate ownership (days)"
            integer
            max={MAX_DAYS}
            value={form.candidateOwnershipDays}
            onChange={setNumber("candidateOwnershipDays")}
            hint={`Prints as “${formatDays(form.candidateOwnershipDays)}”.`}
          />
          <NumberField
            label="Termination notice (days)"
            integer
            max={MAX_DAYS}
            value={form.terminationNoticeDays}
            onChange={setNumber("terminationNoticeDays")}
            hint={`Prints as “${formatDays(form.terminationNoticeDays)}”.`}
          />
        </div>
      </Section>

      <Section
        title="Acceptance & Signatures"
        description="Company name and authorized representatives come from the parties above."
      >
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
              For {form.agencyName.trim() || "the agency"}
            </p>
            <TextField
              label="Designation"
              value={form.agencyDesignation}
              onChange={setText("agencyDesignation")}
            />
            <TextField
              label="Signature"
              value={form.agencySignature}
              onChange={setText("agencySignature")}
              placeholder="Leave empty to sign by hand"
              inputClassName="proposal-signature-font"
              hint="Prints in a handwritten signature style."
            />
            <TextField
              label="Date"
              value={form.agencySignatureDate}
              onChange={setText("agencySignatureDate")}
            />
          </div>
          <div className="space-y-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
              For the client / trucking carrier
            </p>
            <TextField
              label="Designation"
              value={form.clientDesignation}
              onChange={setText("clientDesignation")}
            />
            <TextField
              label="Signature"
              value={form.clientSignature}
              onChange={setText("clientSignature")}
              placeholder="Leave empty to sign by hand"
              inputClassName="proposal-signature-font"
            />
            <TextField
              label="Date"
              value={form.clientSignatureDate}
              onChange={setText("clientSignatureDate")}
            />
          </div>
        </div>
      </Section>

      <div className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <p className="text-sm text-zinc-500">Recruitment fee per driver</p>
          <p className="text-2xl font-bold text-foreground">
            {formatProposalAmount(total)}
          </p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={handleReset}
            className="rounded-xl border border-border px-5 py-2.5 text-sm font-medium text-zinc-600 transition-colors hover:bg-brand-muted"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="rounded-xl border border-brand bg-white px-5 py-2.5 text-sm font-semibold text-brand transition-colors hover:bg-brand-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving
              ? "Saving..."
              : selectedProposalId
                ? "Save changes"
                : "Save proposal"}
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
      {success && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {success}
        </div>
      )}
    </div>
  );
}
