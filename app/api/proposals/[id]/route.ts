import { NextRequest, NextResponse } from "next/server";
import { requireOrganizationAdmin, requireOrganizationMember } from "@/lib/auth";
import { deleteProposal, updateProposal } from "@/lib/db/proposals";
import { ORGANIZATION_BLUE_ID } from "@/lib/organization-ids";

function authError(error: unknown) {
  const message = error instanceof Error ? error.message : "Forbidden";
  return NextResponse.json(
    { error: message },
    { status: message === "Unauthorized" ? 401 : 403 }
  );
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireOrganizationMember(ORGANIZATION_BLUE_ID);
  } catch (error) {
    return authError(error);
  }

  try {
    const [{ id }, body] = await Promise.all([params, request.json()]);
    const input = body as { name?: unknown; data?: unknown } | null;
    const proposal = await updateProposal(id, input?.name, input?.data);
    if (!proposal) {
      return NextResponse.json({ error: "Proposal not found" }, { status: 404 });
    }
    return NextResponse.json({ proposal });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to update proposal";
    const status = /must|invalid|required|between/i.test(message) ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

/** Deleting is permanent, so it is limited to Blue admins. */
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireOrganizationAdmin(ORGANIZATION_BLUE_ID);
  } catch (error) {
    return authError(error);
  }

  try {
    const { id } = await params;
    const deleted = await deleteProposal(id);
    if (!deleted) {
      return NextResponse.json({ error: "Proposal not found" }, { status: 404 });
    }
    return NextResponse.json({ deleted: true });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to delete proposal";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
