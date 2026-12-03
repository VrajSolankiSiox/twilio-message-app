import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { organizationQuery, requireOrganizationId } from "@/lib/org-context";
import {
  PROPOSAL_AMOUNT_FIELDS,
  PROPOSAL_DAY_FIELDS,
  PROPOSAL_TEXT_FIELDS,
} from "@/lib/proposal/defaults";
import type { ProposalData, SavedProposal } from "@/lib/proposal/types";

interface ProposalDocument {
  _id: ObjectId;
  organizationId: string;
  name: string;
  data: ProposalData;
  createdByUserId: string;
  createdAt: Date;
  updatedAt: Date;
}

const MAX_AMOUNT = 1_000_000;
const MAX_DAYS = 365;

let indexesEnsured = false;

async function proposals() {
  const db = await getDb();
  const collection = db.collection<ProposalDocument>("proposals");
  if (!indexesEnsured) {
    await collection.createIndex({ organizationId: 1, updatedAt: -1 });
    indexesEnsured = true;
  }
  return collection;
}

function cleanText(value: unknown, maxLength = 2_000): string {
  if (typeof value !== "string") {
    throw new Error("Proposal contains an invalid text value");
  }
  return value.slice(0, maxLength);
}

function cleanAmount(value: unknown): number {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || amount > MAX_AMOUNT) {
    throw new Error(`Amounts must be between 0 and ${MAX_AMOUNT.toLocaleString("en-US")}`);
  }
  return Math.round(amount * 100) / 100;
}

function cleanDays(value: unknown): number {
  const days = Number(value);
  if (!Number.isInteger(days) || days < 0 || days > MAX_DAYS) {
    throw new Error(`Day counts must be whole numbers between 0 and ${MAX_DAYS}`);
  }
  return days;
}

export function validateProposalData(value: unknown): ProposalData {
  if (!value || typeof value !== "object") {
    throw new Error("Proposal data is required");
  }
  const input = value as Record<string, unknown>;
  const data = {} as ProposalData;
  for (const field of PROPOSAL_TEXT_FIELDS) {
    data[field] = cleanText(input[field]);
  }
  for (const field of PROPOSAL_AMOUNT_FIELDS) {
    data[field] = cleanAmount(input[field]);
  }
  for (const field of PROPOSAL_DAY_FIELDS) {
    data[field] = cleanDays(input[field]);
  }
  return data;
}

function cleanName(value: unknown): string {
  const name = typeof value === "string" ? value.trim() : "";
  if (!name || name.length > 120) {
    throw new Error("Proposal name must be between 1 and 120 characters");
  }
  return name;
}

function serializeProposal(proposal: ProposalDocument): SavedProposal {
  return {
    id: proposal._id.toString(),
    name: proposal.name,
    data: proposal.data,
    createdAt: proposal.createdAt.toISOString(),
    updatedAt: proposal.updatedAt.toISOString(),
  };
}

export async function listProposals(): Promise<SavedProposal[]> {
  const collection = await proposals();
  const rows = await collection
    .find(organizationQuery())
    .sort({ updatedAt: -1 })
    .limit(100)
    .toArray();
  return rows.map(serializeProposal);
}

export async function createProposal(
  userId: string,
  name: unknown,
  data: unknown
): Promise<SavedProposal> {
  const now = new Date();
  const proposal: ProposalDocument = {
    _id: new ObjectId(),
    organizationId: requireOrganizationId(),
    name: cleanName(name),
    data: validateProposalData(data),
    createdByUserId: userId,
    createdAt: now,
    updatedAt: now,
  };
  const collection = await proposals();
  await collection.insertOne(proposal);
  return serializeProposal(proposal);
}

export async function updateProposal(
  id: string,
  name: unknown,
  data: unknown
): Promise<SavedProposal | null> {
  if (!ObjectId.isValid(id)) return null;
  const collection = await proposals();
  const updated = await collection.findOneAndUpdate(
    { _id: new ObjectId(id), ...organizationQuery() },
    {
      $set: {
        name: cleanName(name),
        data: validateProposalData(data),
        updatedAt: new Date(),
      },
    },
    { returnDocument: "after" }
  );
  return updated ? serializeProposal(updated) : null;
}

export async function deleteProposal(id: string): Promise<boolean> {
  if (!ObjectId.isValid(id)) return false;
  const collection = await proposals();
  const result = await collection.deleteOne({
    _id: new ObjectId(id),
    ...organizationQuery(),
  });
  return result.deletedCount === 1;
}
