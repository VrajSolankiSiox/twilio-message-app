import {
  Document,
  Font,
  Image,
  Link,
  Page,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer";
import {
  PROPOSAL_SIGNATURE_FONT_FAMILY,
  PROPOSAL_TITLE,
  dueClause,
  formatDays,
  formatProposalAmount,
  proposalTotal,
} from "@/lib/proposal/defaults";
import type { ProposalData } from "@/lib/proposal/types";

const NAVY = "#15294C";
const BLUE = "#1F4E9A";
const LIGHT = "#E8EEF7";
const BORDER = "#D3DCE8";
const TEXT = "#222222";
const MUTED = "#6B7280";
const RULE = "#4B5563";
const FOOT_RULE = "#E2E5EA";

const styles = StyleSheet.create({
  page: {
    paddingTop: 24,
    paddingBottom: 48,
    paddingHorizontal: 58,
    fontFamily: "Helvetica",
    fontSize: 9,
    color: TEXT,
    backgroundColor: "#FFFFFF",
  },
  /* lineHeight lives here, not on Page: a page-level lineHeight makes react-pdf drop
     dynamic (render-prop) text such as the footer page number. A View resolves a
     unitless lineHeight against its own fontSize, so fontSize must be set here too. */
  body: {
    fontSize: 9,
    lineHeight: 1.36,
  },

  /* Letterhead: logo left, phone and address right */
  letterhead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    marginBottom: 10,
  },
  logo: {
    width: 136,
    height: 28,
    objectFit: "contain",
    objectPosition: "left center",
  },
  website: {
    fontSize: 9.5,
    fontFamily: "Helvetica-Bold",
    color: NAVY,
    textDecoration: "none",
    letterSpacing: 0.2,
  },

  /* Title block */
  eyebrow: {
    textAlign: "center",
    fontSize: 10,
    fontFamily: "Helvetica-Bold",
    color: BLUE,
    letterSpacing: 0.3,
    marginBottom: 4,
  },
  title: {
    textAlign: "center",
    fontSize: 17,
    fontFamily: "Helvetica-Bold",
    color: NAVY,
    lineHeight: 1.2,
    marginBottom: 4,
  },
  subtitle: {
    textAlign: "center",
    fontSize: 9.5,
    color: MUTED,
    marginBottom: 12,
  },

  /* Body */
  paragraph: {
    marginBottom: 5,
  },
  bold: {
    fontFamily: "Helvetica-Bold",
  },
  heading: {
    fontSize: 11.5,
    fontFamily: "Helvetica-Bold",
    color: BLUE,
    marginTop: 7,
    marginBottom: 5,
  },
  listItem: {
    marginBottom: 0.5,
  },
  listBlock: {
    marginBottom: 5,
  },

  /* Bordered two-column tables (parties, signatures) */
  boxTable: {
    marginHorizontal: 12,
    marginTop: 2,
    marginBottom: 4,
    borderWidth: 1,
    borderColor: BORDER,
  },
  row: {
    flexDirection: "row",
  },
  half: {
    width: "50%",
  },
  halfLeft: {
    borderRightWidth: 1,
    borderRightColor: BORDER,
  },
  headCell: {
    backgroundColor: LIGHT,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  headText: {
    fontSize: 8,
    fontFamily: "Helvetica-Bold",
    color: TEXT,
    letterSpacing: 0.2,
  },
  bodyCell: {
    paddingTop: 8,
    paddingBottom: 8,
    paddingHorizontal: 10,
    fontSize: 8.5,
    lineHeight: 1.35,
  },

  partyName: {
    marginBottom: 1.5,
  },

  /* "Label: value" when typed, "Label: ________" (a signing line) when blank */
  fieldRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    marginBottom: 0.5,
  },
  fieldRowSpaced: {
    marginBottom: 10,
  },
  fieldLabel: {
    flexShrink: 0,
  },
  signatureLine: {
    flexGrow: 1,
    flexBasis: 0,
    marginLeft: 2,
    marginRight: 18,
    borderBottomWidth: 0.6,
    borderBottomColor: RULE,
    paddingLeft: 4,
  },
  signatureText: {
    fontFamily: PROPOSAL_SIGNATURE_FONT_FAMILY,
    fontSize: 18,
    lineHeight: 1,
    color: NAVY,
    marginBottom: -3,
  },
  fieldLine: {
    flexGrow: 1,
    flexBasis: 0,
    marginLeft: 2,
    marginRight: 18,
    borderBottomWidth: 0.6,
    borderBottomColor: RULE,
    minHeight: 9.5,
  },

  /* Payment table */
  payTable: {
    marginHorizontal: 12,
    marginTop: 2,
    marginBottom: 2,
    borderWidth: 1,
    borderColor: BORDER,
  },
  payHead: {
    flexDirection: "row",
    backgroundColor: NAVY,
  },
  payHeadCell: {
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  payHeadText: {
    fontSize: 8,
    fontFamily: "Helvetica-Bold",
    color: "#FFFFFF",
    letterSpacing: 0.2,
  },
  payRow: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderTopColor: BORDER,
  },
  payRowTotal: {
    backgroundColor: LIGHT,
  },
  payCell: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    fontSize: 8.5,
    lineHeight: 1.35,
  },
  payDivider: {
    borderRightWidth: 1,
    borderRightColor: BORDER,
  },
  payDividerHead: {
    borderRightWidth: 1,
    borderRightColor: "#3A4B6B",
  },
  colMilestone: { width: "23.5%" },
  colAmount: { width: "13.5%" },
  colTrigger: { width: "63%" },

  disclaimer: {
    marginTop: 18,
    fontSize: 8,
    color: MUTED,
    lineHeight: 1.45,
  },

  /* Running footer (standalone absolute elements: nested Text in an absolute View is dropped) */
  footerRule: {
    position: "absolute",
    left: 46,
    right: 46,
    bottom: 42,
    borderTopWidth: 0.75,
    borderTopColor: FOOT_RULE,
  },
  footerLeft: {
    position: "absolute",
    left: 46,
    bottom: 28,
    fontSize: 7,
    color: MUTED,
    letterSpacing: 0.2,
  },
  footerRight: {
    position: "absolute",
    left: 46,
    right: 46,
    bottom: 28,
    fontSize: 7,
    color: MUTED,
    textAlign: "right",
  },
});

/** The original agreement wraps whole words; react-pdf hyphenates by default. */
const wholeWords = (word: string) => [word];

/** Value if typed, otherwise an underscore blank like the original. */
function fill(value: string, blankLength: number): string {
  return value.trim() || "_".repeat(blankLength);
}

/** P is always given one of this sheet's styles. */
type TextStyle = (typeof styles)[keyof typeof styles];

function P({ children, style }: { children: React.ReactNode; style?: TextStyle }) {
  return (
    <Text style={style ?? styles.paragraph} hyphenationCallback={wholeWords}>
      {children}
    </Text>
  );
}

/** Payment-table cell: wraps whole words like the body text. */
function Cell({ style, children }: { style: TextStyle[]; children: React.ReactNode }) {
  return (
    <Text style={style} hyphenationCallback={wholeWords}>
      {children}
    </Text>
  );
}

function FieldLine({
  label,
  value,
  spaced = false,
}: {
  label: string;
  value: string;
  spaced?: boolean;
}) {
  const typed = value.trim();
  const rowStyle = [styles.fieldRow, spaced ? styles.fieldRowSpaced : {}];
  if (typed) {
    return (
      <View style={rowStyle} wrap={false}>
        <P style={styles.fieldLabel}>
          {label}: {typed}
        </P>
      </View>
    );
  }
  return (
    <View style={rowStyle} wrap={false}>
      <Text style={styles.fieldLabel}>{label}: </Text>
      <View style={styles.fieldLine} />
    </View>
  );
}

let signatureFontSrc: string | null = null;

/**
 * Register the cursive signature font before rendering. `src` is a URL in the browser
 * (e.g. `${origin}/fonts/GreatVibes-Regular.ttf`) or a file path in Node.
 */
export function registerProposalFonts(src: string) {
  if (signatureFontSrc === src) return;
  Font.register({ family: PROPOSAL_SIGNATURE_FONT_FAMILY, src });
  signatureFontSrc = src;
}

/** "Signature:" with the typed name in a cursive hand on the line, or a blank line. */
function SignatureLine({ value }: { value: string }) {
  const typed = value.trim();
  return (
    <View style={[styles.fieldRow, styles.fieldRowSpaced]} wrap={false}>
      <Text style={styles.fieldLabel}>Signature: </Text>
      <View style={styles.signatureLine}>
        {typed ? (
          <Text style={styles.signatureText} hyphenationCallback={wholeWords}>
            {typed}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function Heading({ children }: { children: string }) {
  return (
    <Text style={styles.heading} minPresenceAhead={36}>
      {children}
    </Text>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View wrap={false}>
      <Heading>{title}</Heading>
      {children}
    </View>
  );
}

function List({ items }: { items: string[] }) {
  return (
    <View style={styles.listBlock}>
      {items.map((item) => (
        <P key={item} style={styles.listItem}>
          {item}
        </P>
      ))}
    </View>
  );
}

interface ProposalDocumentProps {
  data: ProposalData;
  logoSrc: string;
}

export default function ProposalDocument({ data, logoSrc }: ProposalDocumentProps) {
  const agency = data.agencyName.trim() || "Revenel Workforce";
  const agencyUpper = agency.toUpperCase();
  const first = formatProposalAmount(data.firstPaymentAmount);
  const second = formatProposalAmount(data.secondPaymentAmount);
  const total = formatProposalAmount(proposalTotal(data));
  const dueDays = formatDays(data.paymentDueBusinessDays);
  const ownershipDays = formatDays(data.candidateOwnershipDays);
  const noticeDays = formatDays(data.terminationNoticeDays);
  const website = data.agencyWebsite.trim();
  const websiteHref = /^https?:\/\//i.test(website) ? website : `https://${website}`;

  return (
    <Document
      title={`${agency} — Driver Recruitment Services Agreement`}
      author="RevenelX"
    >
      <Page size="LETTER" style={styles.page}>
        <View style={styles.body}>
          <View style={styles.letterhead}>
            <Image src={logoSrc} style={styles.logo} />
            {website ? (
              <Link src={websiteHref} style={styles.website}>
                {website}
              </Link>
            ) : null}
          </View>

          <Text style={styles.eyebrow}>{agencyUpper}</Text>
          <Text style={styles.title}>{PROPOSAL_TITLE}</Text>
          <Text style={styles.subtitle}>
            United States Trucking &amp; Transportation Recruitment
          </Text>

          <P>
            This Agreement is entered into as of {fill(data.effectiveDate, 20)} (the
            “Effective Date”) by and between:
          </P>

          <View style={styles.boxTable} wrap={false}>
            <View style={styles.row}>
              <View style={[styles.half, styles.halfLeft, styles.headCell]}>
                <Text style={styles.headText}>RECRUITMENT AGENCY</Text>
              </View>
              <View style={[styles.half, styles.headCell]}>
                <Text style={styles.headText}>CLIENT / TRUCKING CARRIER</Text>
              </View>
            </View>
            <View style={styles.row}>
              <View style={[styles.half, styles.halfLeft, styles.bodyCell]}>
                <P style={styles.partyName}>{agency}</P>
                <FieldLine label="Website" value={data.agencyWebsite} />
                <FieldLine label="Address" value={data.agencyAddress} />
                <FieldLine
                  label="Authorized Representative"
                  value={data.agencyRepresentative}
                />
              </View>
              <View style={[styles.half, styles.bodyCell]}>
                <FieldLine label="Company Name" value={data.clientCompanyName} />
                <FieldLine label="Address" value={data.clientAddress} />
                <FieldLine
                  label="Authorized Representative"
                  value={data.clientRepresentative}
                />
                <FieldLine label="Email" value={data.clientEmail} />
              </View>
            </View>
          </View>

          <Section title="1. Purpose of Agreement">
            <P>
              The purpose of this Agreement is to establish the terms under which {agency}{" "}
              (“Recruitment Agency”) will provide driver sourcing, screening, recruitment,
              and candidate referral services to the Client for its trucking and
              transportation operations in the United States.
            </P>
          </Section>

          <Section title="2. Scope of Recruitment Services">
            <P>
              The Recruitment Agency will use reasonable efforts to:
            </P>
            <List
              items={[
                "• Source truck driver candidates through its recruitment database, professional networks, referrals, and other recruitment channels.",
                "• Conduct initial candidate screening and confirm interest and availability.",
                "• Review basic information supplied by candidates concerning CDL classification, endorsements, driving experience, equipment experience, employment history, and preferences.",
                "• Submit candidate profiles to the Client and coordinate interviews and follow-ups.",
                "• Assist with recruitment coordination through the candidate’s joining process and follow up during the initial onboarding period.",
              ]}
            />
            <P>
              The Client is responsible for final selection, employment decisions,
              qualification approval, background checks, regulatory compliance,
              orientation, and onboarding.
            </P>
          </Section>

          <View wrap={false}>
            <Heading>3. Recruitment Fee and Payment Structure</Heading>
            <P>
              The Client agrees to pay a fixed recruitment fee of{" "}
              <Text style={styles.bold}>USD {total} per successfully placed driver</Text>.
            </P>

            <View style={styles.payTable}>
              <View style={styles.payHead}>
                <View style={[styles.payHeadCell, styles.colMilestone, styles.payDividerHead]}>
                  <Text style={styles.payHeadText}>PAYMENT MILESTONE</Text>
                </View>
                <View style={[styles.payHeadCell, styles.colAmount, styles.payDividerHead]}>
                  <Text style={styles.payHeadText}>AMOUNT</Text>
                </View>
                <View style={[styles.payHeadCell, styles.colTrigger]}>
                  <Text style={styles.payHeadText}>PAYMENT TRIGGER</Text>
                </View>
              </View>
              <View style={styles.payRow} wrap={false}>
                <Cell style={[styles.payCell, styles.colMilestone, styles.payDivider]}>
                  {data.firstPaymentLabel.trim()}
                </Cell>
                <Cell style={[styles.payCell, styles.colAmount, styles.payDivider, styles.bold]}>
                  {first}
                </Cell>
                <Cell style={[styles.payCell, styles.colTrigger]}>
                  {data.firstPaymentTrigger.trim()}
                </Cell>
              </View>
              <View style={styles.payRow} wrap={false}>
                <Cell style={[styles.payCell, styles.colMilestone, styles.payDivider]}>
                  {data.secondPaymentLabel.trim()}
                </Cell>
                <Cell style={[styles.payCell, styles.colAmount, styles.payDivider, styles.bold]}>
                  {second}
                </Cell>
                <Cell style={[styles.payCell, styles.colTrigger]}>
                  {data.secondPaymentTrigger.trim()}
                </Cell>
              </View>
              <View style={[styles.payRow, styles.payRowTotal]} wrap={false}>
                <Cell style={[styles.payCell, styles.colMilestone, styles.payDivider, styles.bold]}>
                  {data.totalLabel.trim()}
                </Cell>
                <Cell style={[styles.payCell, styles.colAmount, styles.payDivider, styles.bold]}>
                  {total}
                </Cell>
                <Cell style={[styles.payCell, styles.colTrigger, styles.bold]}>
                  {data.totalNote.trim()}
                </Cell>
              </View>
            </View>
          </View>

          <Section title="Payment Terms">
            <List
              items={[
                `a. The first payment of ${first} becomes due ${dueClause(data.firstPaymentDue)}.`,
                `b. The remaining ${second} becomes due ${dueClause(data.secondPaymentDue)}.`,
                `c. Each milestone payment must be made within ${dueDays} business days after the applicable milestone is reached.`,
                "d. The Client will promptly notify the Recruitment Agency when each milestone is reached and provide reasonable confirmation if requested.",
                "e. Each placement will be invoiced separately. Payments will be made using a method mutually agreed upon by the Parties.",
              ]}
            />
          </Section>

          <Section title="4. Candidate Ownership and Introduction">
            <List
              items={[
                "a. A candidate formally introduced by the Recruitment Agency is a “Referred Candidate.”",
                `b. Candidate ownership applies for ${ownershipDays} days from the date of documented submission.`,
                `c. If the Client hires a Referred Candidate during this period, directly or through another hiring channel, the ${total} recruitment fee applies.`,
                "d. The Client will not knowingly bypass the Recruitment Agency to avoid payment for a Referred Candidate.",
                "e. No fee is due for a duplicate candidate if the Client can demonstrate that the candidate was already actively in its recruitment pipeline before the Agency’s documented introduction.",
              ]}
            />
          </Section>

          <Section title="5. Client Responsibilities">
            <P>
              The Client agrees to provide accurate job requirements, compensation details,
              routes, equipment requirements, and hiring criteria; communicate interview
              decisions promptly; conduct all required background and regulatory screening;
              and provide accurate employment terms to candidates.
            </P>
            <P>
              The Client is responsible for applicable driver qualification and safety
              compliance, including required MVR, PSP, Clearinghouse, drug and alcohol
              testing, prior-employer inquiries, qualification records, and final
              eligibility determinations.
            </P>
          </Section>

          <Section title="6. Replacement Policy">
            <P>
              Any replacement guarantee must be agreed upon separately in writing before
              recruitment begins. Unless otherwise agreed in writing, the fee covers
              sourcing and placement services and does not include a free replacement or
              refund guarantee.
            </P>
          </Section>

          <Section title="7. No Guarantee of Employment or Performance">
            <P>
              The Recruitment Agency will make reasonable efforts to source and present
              suitable candidates but does not guarantee that a candidate will be hired,
              remain employed for a particular period, pass the Client’s checks, or meet
              the Client’s operational performance expectations. The Client retains sole
              responsibility for hiring decisions and employment management.
            </P>
          </Section>

          <Section title="8. Confidentiality">
            <P>
              Each Party will protect confidential candidate information, business
              information, recruitment records, and proprietary information received from
              the other Party, and will use candidate information only for legitimate
              recruitment and hiring purposes, subject to applicable privacy and
              data-protection laws.
            </P>
          </Section>

          <Section title="9. Termination">
            <P>
              Either Party may terminate this Agreement by giving {noticeDays} days’
              written notice. Termination does not affect fees already earned or payment
              obligations for placements made before termination. Candidate ownership
              provisions continue for the applicable {data.candidateOwnershipDays}-day
              period for candidates introduced before termination.
            </P>
          </Section>

          <Section title="10. Independent Contractor Relationship">
            <P>
              The Recruitment Agency acts as an independent service provider. Nothing in
              this Agreement creates an employment, partnership, joint venture, or agency
              relationship between the Parties. The Client is solely responsible for
              employing, compensating, supervising, and managing drivers it hires.
            </P>
          </Section>

          <Section title="11. Limitation of Liability">
            <P>
              The Recruitment Agency is not responsible for a driver’s subsequent actions,
              employment performance, accidents, regulatory violations, or failure to meet
              operational requirements, except to the extent directly caused by the
              Agency’s breach of this Agreement or applicable law. Neither Party will be
              liable for indirect or consequential damages to the extent permitted by
              applicable law.
            </P>
          </Section>

          <Section title="12. Governing Law and Dispute Resolution">
            <P>
              This Agreement will be governed by the laws of the State of{" "}
              {fill(data.governingState, 22)}, United States, without regard to
              conflict-of-law rules. The Parties will first attempt to resolve disputes
              through good-faith negotiations. Any unresolved dispute will be brought
              before a court with appropriate jurisdiction.
            </P>
          </Section>

          <Section title="13. Entire Agreement">
            <P>
              This Agreement is the complete understanding between the Parties concerning
              the recruitment services described herein. Any amendment must be in writing
              and signed or otherwise expressly accepted by both Parties.
            </P>
          </Section>

          <View wrap={false}>
            <Heading>14. Acceptance and Signatures</Heading>
            <P>
              By signing below, the Parties acknowledge that they have read, understood,
              and agreed to this Agreement.
            </P>

            <View style={styles.boxTable}>
              <View style={styles.row}>
                <View style={[styles.half, styles.halfLeft, styles.headCell]}>
                  <Text style={styles.headText}>FOR {agencyUpper}</Text>
                </View>
                <View style={[styles.half, styles.headCell]}>
                  <Text style={styles.headText}>FOR THE CLIENT / TRUCKING CARRIER</Text>
                </View>
              </View>
              <View style={styles.row}>
                <View style={[styles.half, styles.halfLeft, styles.bodyCell]}>
                  <FieldLine
                    spaced
                    label="Authorized Representative"
                    value={data.agencyRepresentative}
                  />
                  <FieldLine spaced label="Designation" value={data.agencyDesignation} />
                  <SignatureLine value={data.agencySignature} />
                  <FieldLine spaced label="Date" value={data.agencySignatureDate} />
                </View>
                <View style={[styles.half, styles.bodyCell]}>
                  <FieldLine spaced label="Company Name" value={data.clientCompanyName} />
                  <FieldLine
                    spaced
                    label="Authorized Representative"
                    value={data.clientRepresentative}
                  />
                  <FieldLine spaced label="Designation" value={data.clientDesignation} />
                  <SignatureLine value={data.clientSignature} />
                  <FieldLine spaced label="Date" value={data.clientSignatureDate} />
                </View>
              </View>
            </View>

            <P style={styles.disclaimer}>
              Draft for business review. The Parties should obtain advice from qualified
              U.S. counsel regarding applicable state law, recruitment regulations, privacy
              requirements, and enforceability before signing.
            </P>
          </View>
        </View>

        <View style={styles.footerRule} fixed />
        <Text style={styles.footerLeft} fixed>
          {agencyUpper}  |  {PROPOSAL_TITLE}
        </Text>
        <Text
          style={styles.footerRight}
          fixed
          render={({ pageNumber }) => `Page ${pageNumber}`}
        />
      </Page>
    </Document>
  );
}
