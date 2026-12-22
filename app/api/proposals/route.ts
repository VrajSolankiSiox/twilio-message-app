import { NextRequest, NextResponse } from "next/server";
import { requireOrganizationMember } from "@/lib/auth";
import { createProposal, listProposals } from "@/lib/db/proposals";
import { ORGANIZATION_BLUE_ID } from "@/lib/organization-ids";

/** Proposals are a RevenelX Blue tool: any Blue member may use them, only admins may delete. */
function authError(error: unknown) {
  const message = error instanceof Error ? error.message : "Forbidden";
  return NextResponse.json(
    { error: message },
    { status: message === "Unauthorized" ? 401 : 403 }
  );
}

export async function GET() {
  try {
    await requireOrganizationMember(ORGANIZATION_BLUE_ID);
  } catch (error) {
    return authError(error);
  }

  try {
    return NextResponse.json({ proposals: await listProposals() });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to load proposals";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  let session;
  try {
    session = await requireOrganizationMember(ORGANIZATION_BLUE_ID);
  } catch (error) {
    return authError(error);
  }

  try {
    const body = await request.json();
    const proposal = await createProposal(session.userId, body?.name, body?.data);
    return NextResponse.json({ proposal }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to save proposal";
    const status = /must|invalid|required|between/i.test(message) ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
