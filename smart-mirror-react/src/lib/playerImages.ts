// The picture of a match preview's main player (WorldCupMatches'
// `todayPreview`): a transparent cut-out from TheSportsDB — the look of a TV
// sports guide's match poster. Cut-outs only: a player without one is left
// out, and the card shows his side's flag on its own (an ordinary photo, with
// its background, did not sit well on the poster). Free with no account, on
// TheSportsDB's public key "123" through the dev server's /api-sportsdb
// proxy. Looked up once a session per player.

export interface PlayerImage {
  /** A transparent PNG of the player, head and shoulders. */
  src: string;
}

const SEARCH = "/api-sportsdb/api/v1/json/123/searchplayers.php?p=";

/** A name for comparing: no accents, case or punctuation ("Güler" = "Guler"). */
const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z]+/g, " ")
    .trim();

interface SportsDbPlayer {
  strPlayer?: string | null;
  strSport?: string | null;
  strNationality?: string | null;
  strCutout?: string | null;
}

/** The player's cut-out, matched on his full name — a near miss is a
 *  different man ("Esposito" finds Sebastiano, not Pio) — and, where two
 *  share it, on his country. */
async function sportsDbCutout(
  name: string,
  country: string | undefined,
): Promise<string | null> {
  try {
    const res = await fetch(SEARCH + encodeURIComponent(name));
    if (!res.ok) return null;
    const d = (await res.json()) as { player?: SportsDbPlayer[] | null };
    const want = norm(name);
    const same = (d.player ?? []).filter(
      (p) =>
        p.strSport === "Soccer" &&
        !!p.strCutout &&
        norm(p.strPlayer ?? "") === want,
    );
    const from = country ? norm(country) : "";
    const pick =
      same.find((p) => from && norm(p.strNationality ?? "") === from) ??
      (same.length === 1 ? same[0] : undefined);
    return pick?.strCutout ?? null;
  } catch {
    return null;
  }
}

const found = new Map<string, Promise<PlayerImage | null>>();

/** The cut-out of `name`, who plays for `country` (or a club: then only his
 *  name decides), or null when there is none. */
export function playerImage(
  name: string,
  country?: string,
): Promise<PlayerImage | null> {
  const key = `${name.trim()}|${country ?? ""}`;
  let image = found.get(key);
  if (!image) {
    image = sportsDbCutout(name.trim(), country).then((cutout) =>
      cutout ? { src: cutout } : null,
    );
    found.set(key, image);
  }
  return image;
}
