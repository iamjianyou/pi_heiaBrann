// Football league standings via TheSportsDB (https://www.thesportsdb.com).
// Free, no API key (public test key "3"). Routed through the Vite dev-server
// proxy -> https://www.thesportsdb.com/api/v1/json/3, since the Electron
// renderer blocks the cross-origin fetch.

const API_BASE = "/api-sportsdb/api/v1/json/3";

export interface StandingRow {
  rank: number;
  team: string;
  badge: string | null;
  /** Group name for tournament tables, e.g. "Group A"; null for single tables. */
  group: string | null;
  played: number;
  win: number;
  draw: number;
  loss: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  /** Recent results string, e.g. "WWDLW" (most recent last); may be empty. */
  form: string | null;
  /** Qualification/relegation note, e.g. "Champions League"; may be empty. */
  description: string | null;
}

export interface LeagueTable {
  league: string;
  season: string;
  rows: StandingRow[];
}

/**
 * The season string TheSportsDB expects (e.g. "2025-2026"). European seasons
 * span Aug–May, so before July we're still in the season that started last year.
 */
export function currentSeason(date = new Date()): string {
  const y = date.getFullYear();
  const m = date.getMonth() + 1; // 1–12
  return m >= 7 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
}

function num(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

interface RawRow {
  intRank?: string;
  strTeam?: string;
  strBadge?: string | null;
  intPlayed?: string;
  intWin?: string;
  intDraw?: string;
  intLoss?: string;
  intGoalsFor?: string;
  intGoalsAgainst?: string;
  intGoalDifference?: string;
  intPoints?: string;
  strForm?: string | null;
  strDescription?: string | null;
  strGroup?: string | null;
  strLeague?: string;
}

export async function fetchLeagueTable(leagueId: number, season: string): Promise<LeagueTable> {
  const res = await fetch(
    `${API_BASE}/lookuptable.php?l=${leagueId}&s=${encodeURIComponent(season)}`
  );
  if (!res.ok) throw new Error(`TheSportsDB HTTP ${res.status}`);
  const json = await res.json();
  const table = (json.table as RawRow[] | null) ?? [];

  const rows: StandingRow[] = table
    .map((r) => ({
      rank: num(r.intRank),
      team: r.strTeam ?? "",
      badge: r.strBadge || null,
      group: r.strGroup || null,
      played: num(r.intPlayed),
      win: num(r.intWin),
      draw: num(r.intDraw),
      loss: num(r.intLoss),
      goalsFor: num(r.intGoalsFor),
      goalsAgainst: num(r.intGoalsAgainst),
      goalDifference: num(r.intGoalDifference),
      points: num(r.intPoints),
      form: r.strForm || null,
      description: r.strDescription || null,
    }))
    .sort((a, b) => (a.group ?? "").localeCompare(b.group ?? "") || a.rank - b.rank);

  return {
    league: table[0]?.strLeague ?? "",
    season,
    rows,
  };
}
