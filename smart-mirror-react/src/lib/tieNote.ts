// Reading ESPN's two-legged-tie headline. The team-schedule feed reports the
// aggregate and the club going through only as free text on the second leg,
// e.g. "2nd Leg - SK Brann win 5-3 on aggregate".

// → [_, "SK Brann", "5", "3", "aggregate"]. ESPN words it "win", "wins" or
// "advance"/"advances" depending on the round.
const TIE_OUTCOME =
  /(?:^|-\s*)([^-]+?)\s+(?:wins?|advances?)\s+(\d+)-(\d+)\s+on\s+(aggregate|penalties)/i;

/** Which leg of a two-legged tie: "2nd Leg - …" → "2. KAMP". Null for single ties. */
export function legLabel(note?: string | null): string | null {
  const m = /^(\d)(?:st|nd|rd|th)\s+leg/i.exec(note ?? "");
  return m ? `${m[1]}. KAMP` : null;
}

/**
 * How a tie was settled: "…win 5-3 on aggregate" → "5–3 sammenlagt", winner
 * first, club omitted. Null when the headline has no aggregate.
 */
export function aggregateLabel(
  note?: string | null,
  /** Abbreviate for a card that can't spare the width ("6–5 saml."). */
  short = false,
): string | null {
  const m = TIE_OUTCOME.exec(note ?? "");
  if (!m) return null;
  const pens = /penalt/i.test(m[4]);
  const how = short
    ? pens
      ? "str."
      : "saml."
    : pens
      ? "på straffer"
      : "sammenlagt";
  return `${m[2]}–${m[3]} ${how}`;
}

/** The club ESPN says won a two-legged tie (from the headline), else null. */
export function tieWinner(note?: string | null): string | null {
  const m = TIE_OUTCOME.exec(note ?? "");
  return m ? m[1].trim() : null;
}
