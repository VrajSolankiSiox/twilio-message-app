import {
  Document,
  Font,
  Image,
  Page,
  Path,
  StyleSheet,
  Svg,
  Text,
  View,
} from "@react-pdf/renderer";
import {
  DISPATCH_AGREEMENT_DISPATCHER_LINE,
  DISPATCH_AGREEMENT_FONT_FAMILY,
  DISPATCH_AGREEMENT_FONT_FILES,
  DISPATCH_AGREEMENT_FOOTER,
  DISPATCH_AGREEMENT_SIGNATURE_FONT_FAMILY,
  DISPATCH_AGREEMENT_SUBTITLE,
  DISPATCH_AGREEMENT_TITLE,
  carrierContact,
  formatFeeNumber,
} from "@/lib/dispatch-agreement/defaults";
import { DISPATCH_AGREEMENT_CLAUSES } from "@/lib/dispatch-agreement/clauses";
import type { DispatchAgreementData } from "@/lib/dispatch-agreement/types";

/*
 * Laid out to match the original Word document (Revenelx_Carrier_Dispatch_Services_Agreement):
 * A4, 35pt top and 50pt side margins, Calibri 10pt (Carlito here, same metrics), headings
 * #2F5597. A single line is the font's natural height (1.2207 × size, baseline at 0.952 ×
 * size), exactly as in Word, so only body text sets a lineHeight (Word's 1.1 line spacing).
 *
 * Word collapses the space between paragraphs to the larger of "space after" and the next
 * paragraph's "space before"; react-pdf adds margins, so each element below carries only a
 * marginTop: that collapsed gap.
 */
const HEADING_BLUE = "#2F5597";
const FOOTER_GREY = "#7F7F7F";

/** Rows of "Dispatch Fee (choose one)": the ☐ (Segoe UI Symbol in Word) makes them taller. */
const FEE_ROW_HEIGHT = 13.44;
const FEE_ROW_BASELINE = 10.75;
const BASELINE_10PT = 9.52;

/**
 * Word sets text without kerning or ligatures. Turning them off keeps every line the width
 * Word measured (so lines break where they do in the original) and keeps "ti"/"fi" as
 * separate letters, so the PDF's text copies and searches correctly.
 */
const WORD_SHAPING = {
  fontFeatureSettings: { kern: false, liga: false, clig: false },
} as const;

const styles = StyleSheet.create({
  page: {
    /* Word's margins. Page 1 has no footer; page 2's text ends far above the footer. */
    paddingTop: 35,
    paddingBottom: 35,
    paddingHorizontal: 50,
    fontFamily: DISPATCH_AGREEMENT_FONT_FAMILY,
    fontSize: 10,
    color: "#000000",
    backgroundColor: "#FFFFFF",
    ...WORD_SHAPING,
  },
  body: {
    fontSize: 10,
  },

  logo: {
    width: 213.75,
    height: 64.5,
    alignSelf: "center",
  },
  title: {
    fontSize: 12,
    fontWeight: "bold",
    color: HEADING_BLUE,
    textAlign: "center",
    marginTop: 6,
  },
  subtitle: {
    fontSize: 8,
    fontStyle: "italic",
    textAlign: "center",
    marginTop: 5,
  },

  /* Effective Date … Carrier Email / Phone */
  infoLineFirst: {
    fontSize: 10,
    marginTop: 12,
  },
  infoLine: {
    fontSize: 10,
    marginTop: 8,
  },

  heading: {
    fontSize: 13,
    fontWeight: "bold",
    color: HEADING_BLUE,
    marginTop: 8,
  },
  /* Section 7 starts page 2 (a page break in the original) */
  headingAfterBreak: {
    marginTop: 0,
  },
  paragraph: {
    fontSize: 10,
    lineHeight: 1.2207 * 1.1,
    marginTop: 3,
  },
  paragraphAfterBreak: {
    marginTop: 5,
  },

  feeHeading: {
    fontSize: 12,
    fontWeight: "bold",
    color: HEADING_BLUE,
    marginTop: 12,
  },
  feeOption: {
    position: "relative",
    height: FEE_ROW_HEIGHT,
    paddingTop: FEE_ROW_BASELINE - BASELINE_10PT,
    marginTop: 1,
  },
  feeOptionFirst: {
    marginTop: 5,
  },
  feeOptionText: {
    fontSize: 10,
    marginLeft: 28.94,
  },
  /* Calibri ● at 7pt: a 3pt dot, 0.47–3.46pt above the baseline */
  bullet: {
    position: "absolute",
    left: 5.64,
    top: FEE_ROW_BASELINE - 3.46,
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: "#000000",
  },
  /* Segoe UI Symbol ☐ at 10pt: a 7pt box standing on the baseline */
  checkbox: {
    position: "absolute",
    left: 18.82,
    top: FEE_ROW_BASELINE - 6.97,
    width: 6.98,
    height: 6.97,
    borderWidth: 0.6,
    borderColor: "#000000",
  },

  signaturesHeading: {
    fontSize: 11,
    fontWeight: "bold",
    color: HEADING_BLUE,
    marginTop: 12,
  },
  carrierHeading: {
    fontSize: 8,
    fontWeight: "bold",
    color: HEADING_BLUE,
    marginTop: 18,
  },
  signatureFieldFirst: {
    fontSize: 10,
    marginTop: 5,
  },
  signatureField: {
    fontSize: 10,
    marginTop: 8,
  },
  signatureRow: {
    flexDirection: "row",
    marginTop: 8,
  },
  signatureLine: {
    position: "relative",
  },
  /* Great Vibes 16pt (descent 6.42pt): its baseline sits 1pt above the text baseline, just
     over the underscores, which lie 2.69pt above the bottom of the 10pt line box. */
  signatureText: {
    position: "absolute",
    left: 6,
    bottom: 2.69 + 1 - 6.42,
    fontFamily: DISPATCH_AGREEMENT_SIGNATURE_FONT_FAMILY,
    fontSize: 16,
    color: "#1F2A44",
  },

  acknowledgement: {
    fontSize: 7,
    fontStyle: "italic",
    marginTop: 30,
  },

  /* A typed value sits on its blank: underlined, in place of the underscores. */
  filled: {
    textDecoration: "underline",
  },

  /* 6.5pt grey, baseline 37pt above the bottom edge, from page 2 on */
  footer: {
    position: "absolute",
    left: 50,
    right: 50,
    bottom: 35.26,
    fontSize: 6.5,
    color: FOOTER_GREY,
    textAlign: "center",
  },
});

/** Word wraps whole words and never hyphenates; react-pdf hyphenates English by default. */
const wholeWords = (word: string) => [word];

type Style = (typeof styles)[keyof typeof styles];

function Line({ style, children }: { style?: Style | Style[]; children: React.ReactNode }) {
  return (
    <Text style={style} hyphenationCallback={wholeWords}>
      {children}
    </Text>
  );
}

/** The typed value, or the original's run of underscores when left empty. */
function Blank({ value, length }: { value: string; length: number }) {
  const typed = value.trim();
  return typed ? <Text style={styles.filled}>{typed}</Text> : <Text>{"_".repeat(length)}</Text>;
}

/**
 * A numbered clause, broken into the original's lines. Like Word's "keep with next", the
 * heading moves to the next page unless two lines of its text fit after it; the text itself
 * may split across pages (only if long carrier details push page 1 over).
 */
function Section({
  title,
  lines,
  breakBefore = false,
}: {
  title: string;
  lines: string[];
  breakBefore?: boolean;
}) {
  return (
    <View break={breakBefore}>
      <Text
        style={breakBefore ? [styles.heading, styles.headingAfterBreak] : styles.heading}
        hyphenationCallback={wholeWords}
        minPresenceAhead={30}
      >
        {title}
      </Text>
      <Line
        style={breakBefore ? [styles.paragraph, styles.paragraphAfterBreak] : styles.paragraph}
      >
        {lines.join("\n")}
      </Line>
    </View>
  );
}

function FeeOption({
  checked,
  first = false,
  children,
}: {
  checked: boolean;
  first?: boolean;
  children: React.ReactNode;
}) {
  return (
    <View style={first ? [styles.feeOption, styles.feeOptionFirst] : styles.feeOption} wrap={false}>
      <View style={styles.bullet} />
      <View style={styles.checkbox}>
        {checked ? (
          <Svg width={5.78} height={5.77} viewBox="0 0 10 10">
            <Path d="M1.8 5.3 L4.1 7.6 L8.4 2.3" stroke="#000000" strokeWidth={1.4} fill="none" />
          </Svg>
        ) : null}
      </View>
      <Line style={styles.feeOptionText}>{children}</Line>
    </View>
  );
}

/** "Signature: ____" with a typed name written across the line in a cursive hand. */
function SignatureLine({ value }: { value: string }) {
  const typed = value.trim();
  return (
    <View style={styles.signatureRow} wrap={false}>
      <Text style={styles.body}>Signature: </Text>
      <View style={styles.signatureLine}>
        <Text style={styles.body}>{"_".repeat(32)}</Text>
        {typed ? (
          <Text style={styles.signatureText} hyphenationCallback={wholeWords}>
            {typed}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function SignatureBlock({
  representative,
  representativeBlank,
  title,
  signature,
  date,
}: {
  representative: string;
  representativeBlank: number;
  title: string;
  signature: string;
  date: string;
}) {
  return (
    <View wrap={false}>
      <Line style={styles.signatureFieldFirst}>
        Authorized Representative: <Blank value={representative} length={representativeBlank} />
      </Line>
      <Line style={styles.signatureField}>
        Title: <Blank value={title} length={18} />
      </Line>
      <SignatureLine value={signature} />
      <Line style={styles.signatureField}>
        Date: <Blank value={date} length={18} />
      </Line>
    </View>
  );
}

let registeredFontBase: string | null = null;

/**
 * Register the agreement's fonts before rendering. `base` is the site origin in the browser
 * (e.g. `https://app.example.com`) or the absolute path of `public` in Node.
 */
export function registerDispatchAgreementFonts(base: string) {
  if (registeredFontBase === base) return;
  Font.register({
    family: DISPATCH_AGREEMENT_FONT_FAMILY,
    fonts: [
      { src: `${base}${DISPATCH_AGREEMENT_FONT_FILES.regular}` },
      { src: `${base}${DISPATCH_AGREEMENT_FONT_FILES.bold}`, fontWeight: "bold" },
      { src: `${base}${DISPATCH_AGREEMENT_FONT_FILES.italic}`, fontStyle: "italic" },
    ],
  });
  Font.register({
    family: DISPATCH_AGREEMENT_SIGNATURE_FONT_FAMILY,
    src: `${base}${DISPATCH_AGREEMENT_FONT_FILES.signature}`,
  });
  registeredFontBase = base;
}

interface DispatchAgreementDocumentProps {
  data: DispatchAgreementData;
  logoSrc: string;
}

export default function DispatchAgreementDocument({
  data,
  logoSrc,
}: DispatchAgreementDocumentProps) {
  const percent = data.feeType === "percent" ? formatFeeNumber(data.feePercent) : "";
  const perLoad = data.feeType === "perLoad" ? formatFeeNumber(data.feePerLoad) : "";
  const other = data.feeType === "other" ? data.feeOther : "";

  return (
    <Document
      title="Revenelx Carrier Dispatch Services Agreement"
      author="Revenelx LLC"
      subject={data.carrierLegalName.trim() || undefined}
    >
      <Page size="A4" style={styles.page}>
        <View style={styles.body}>
          <Image src={logoSrc} style={styles.logo} />
          <Line style={styles.title}>{DISPATCH_AGREEMENT_TITLE}</Line>
          <Line style={styles.subtitle}>{DISPATCH_AGREEMENT_SUBTITLE}</Line>

          <Line style={styles.infoLineFirst}>
            Effective Date: <Blank value={data.effectiveDate} length={20} />
          </Line>
          <Line style={styles.infoLine}>{DISPATCH_AGREEMENT_DISPATCHER_LINE}</Line>
          <Line style={styles.infoLine}>
            Carrier Legal Name: <Blank value={data.carrierLegalName} length={20} />
            {"    "}DBA: <Blank value={data.carrierDba} length={20} />
          </Line>
          <Line style={styles.infoLine}>
            USDOT #: <Blank value={data.carrierUsdot} length={10} />
            {"    "}MC #: <Blank value={data.carrierMc} length={10} />
            {"    "}Address: <Blank value={data.carrierAddress} length={30} />
          </Line>
          <Line style={styles.infoLine}>
            Carrier Email / Phone: <Blank value={carrierContact(data)} length={50} />
          </Line>

          {DISPATCH_AGREEMENT_CLAUSES.map((clause) => (
            <Section
              key={clause.title}
              title={clause.title}
              lines={clause.lines}
              breakBefore={clause.pageBreakBefore}
            />
          ))}

          <View wrap={false}>
            <Line style={styles.feeHeading}>Dispatch Fee (choose one):</Line>
            <FeeOption checked={data.feeType === "percent"} first>
              <Blank value={percent} length={6} />% of agreed gross revenue
            </FeeOption>
            <FeeOption checked={data.feeType === "perLoad"}>
              $<Blank value={perLoad} length={7} /> per load
            </FeeOption>
            <FeeOption checked={data.feeType === "other"}>
              Other: <Blank value={other} length={10} />
            </FeeOption>
          </View>

          <View wrap={false}>
            <Line style={styles.signaturesHeading}>SIGNATURES</Line>
            <SignatureBlock
              representative={data.dispatcherRepresentative}
              representativeBlank={18}
              title={data.dispatcherTitle}
              signature={data.dispatcherSignature}
              date={data.dispatcherSignatureDate}
            />
          </View>

          <View wrap={false}>
            <Line style={styles.carrierHeading}>CARRIER</Line>
            <SignatureBlock
              representative={data.carrierRepresentative}
              representativeBlank={23}
              title={data.carrierTitle}
              signature={data.carrierSignature}
              date={data.carrierSignatureDate}
            />
          </View>

          <Line style={styles.acknowledgement}>
            The parties acknowledge that they have read and agreed to the terms of this Agreement and the completed Commercial Terms above.
          </Line>
        </View>

        <Text
          style={styles.footer}
          fixed
          render={({ pageNumber }) => (pageNumber > 1 ? DISPATCH_AGREEMENT_FOOTER : "")}
        />
      </Page>
    </Document>
  );
}
