// The football panel's config: the match rows, the live bar, the Conference
// League line and the scorers (config/modules/eliteserien.ts).

export interface WorldCupMatchesConfig {
  /** Heading above the strip; omit to hide. */
  title?: string;
  /** Re-poll interval in ms. Default 60000 (1 min) so live scores update. */
  updateInterval?: number;
  /** Max upcoming fixtures shown. Default 8. */
  maxUpcoming?: number;
  /** Max recent results shown. Default 4. */
  maxFinished?: number;
  /** Carousel seconds per card; higher = slower. Default 5. */
  marqueeSpeed?: number;
  /** How long each view holds the rotating row, ms. Default 12000. A view with
   *  its own hold (see `competitionLane.holdMs`) overrides this. */
  rotateMs?: number;
  /** The club row ("Neste klubbkamper") is home; the competition lane only
   *  takes turns with it while its next match kicks off within this many
   *  days, or one of its matches is on. Further off, the row stays on the
   *  club matches and does not switch. Default: always take turns. */
  rotateWithinDays?: number;
  /** Today's kickoffs as big preview cards — a match-day poster for each:
   *  the two sides' names large, their flags (or club crests) in diamonds,
   *  the kickoff time on a blue tag. They take the place of both rows for a
   *  turn of the rotation, three at a time (more take a turn per three),
   *  and hand back to the rows. Off unless set. */
  todayPreview?: {
    /** How long each turn of up to three cards is up, ms. Default 8000. */
    holdMs?: number;
  };
  /** Include the "Kommende kamper" carousel in the row. Default true. */
  showUpcomingCarousel?: boolean;
  /** ESPN league slug (e.g. "nor.1") to show a domestic league instead of the
   *  World Cup; the trophy icon and scorers row then default off. */
  league?: string;
  /** Show the top-scorers row. Default true, false when `league` is set. */
  showScorers?: boolean;
  /** Live-bar centre logo: URL or public/ path. Defaults to the FIFA trophy. */
  centerIcon?: string;
  /** Accent colour for the live bar and badges. Only applies with `league`;
   *  defaults to an Eliteserien blue. */
  accent?: string;
  /** Clubs exempt from low-activity throttling (this feed and `extraTeams`).
   *  Omit and ANY match in the feed breaks the quiet window. Names match
   *  loosely ("Brann" = "SK Brann", "Norge" = the feed's "Norway"). */
  liveExceptionTeams?: string[];
  /** Show the league table ("Stillingen") beside "Nylig spilt". Default true;
   *  false hides it and gives the results the full width of the panel. */
  showStandings?: boolean;
  /** One club's European campaign as a second row under the league row. */
  conference?: ConferenceLeagueConfig;
  /** Extra clubs folded into the rotating row's fixtures and results. */
  extraTeams?: ExtraTeamConfig[];
  /** Give one competition a swimlane of its own in the rotating row. Its
   *  fixtures leave "Neste kamper denne uken" and the "Kommende kamper"
   *  carousel, and take their own turn in the row instead. Results are not
   *  affected — "Nylig spilt" is a separate row and still pools everything. */
  competitionLane?: CompetitionLaneConfig;
}

/** One competition pulled out of the shared fixture rows into a lane of its
 *  own, taking turns with them in the rotating row. */
export interface CompetitionLaneConfig {
  /** The `extraTeams` label whose matches move into the lane, e.g. "NL". */
  label: string;
  /** Heading over the lane, e.g. "NATIONS LEAGUE". */
  title: string;
  /** ESPN slug of the competition, e.g. "uefa.nations". Set it and the lane
   *  shows the WHOLE competition's fixtures on its own feed, not just the
   *  `extraTeams` side's; omit it and the lane carries that side's matches
   *  alone. */
  slug?: string;
  /** Narrow the lane to matches involving these sides — a whole competition is
   *  far more than a panel can hold, and most of it is nations nobody here is
   *  watching. A match qualifies if EITHER side is listed, so the others still
   *  appear as opponents. Omit for every match. Norwegian or ESPN's English,
   *  whichever reads better ("Norge" or "Norway"). */
  teams?: string[];
  /** Sides pinned to the left of the lane, in this order; everything else
   *  follows by kickoff. Names match loosely, in either language. They are
   *  also the sides `liveAlbum` watches. */
  pinTeams?: string[];
  /** Photo album put on the background while a `pinTeams` side is playing
   *  in this competition (lib/liveAlbum.ts). This mirror has no photo
   *  background, so it changes nothing here. Omit for none. */
  liveAlbum?: string;
  /** Cards the lane shows. Default 12 — a whole competition's matchday is far
   *  more than the strip can hold, and the pinned sides come first. */
  maxCards?: number;
  /** How long the lane holds the row when it comes round, ms. Defaults to the
   *  panel's `rotateMs`; raise it to give the competition the longer look. */
  holdMs?: number;
  /** Heading for a SECOND lane carrying the competition's latest results,
   *  which takes its own turn in the rotating row. Omit and there is no such
   *  lane — the results then live only in "Nylig spilt", which still carries
   *  them either way. */
  resultsTitle?: string;
  /** Cards that results lane shows, newest first. Defaults to `maxCards`. */
  resultsMaxCards?: number;
  /** How long it holds the row, ms. Defaults to this lane's `holdMs`. */
  resultsHoldMs?: number;
  /** Cap, in days, on how far back the competition's OWN results reach
   *  "Nylig spilt". Omit for no cap: every result the feed still carries shows,
   *  which is the default, since that row scrolls and a result nobody can find
   *  is worse than a long row. Set it to drop a round before the next one. */
  resultsMaxAgeDays?: number;
}

/** One club's campaign in another competition, merged into a league panel's
 *  rotating row, from ESPN's per-team schedule (two requests per slug). */
export interface ExtraTeamConfig {
  /** ESPN team id, e.g. "2980" (Bodø/Glimt). */
  teamId: string;
  /** ESPN league slugs to read; qualifiers and the main competition are
   *  separate feeds, and a slug the club isn't in adds nothing. */
  slugs: string[];
  /** Only the club's matches against these sides (ESPN team ids) — e.g.
   *  Real Madrid with ["83"] (Barcelona) follows El Clásico and nothing
   *  else. Omit for all of its matches. */
  against?: string[];
  /** Short competition tag, e.g. "CL"; also the badge's fallback text. */
  label?: string;
  /** Badge on each merged card, white for the dark card. Defaults to the ESPN
   *  league logo; "" shows none. */
  logo?: string;
  /** Max age of merged results — ESPN still serves last season's feed between
   *  seasons. Default 14; 0 merges no results. */
  resultsMaxAgeDays?: number;
  /** Only merge fixtures within this many days. Default 35. */
  fixturesMaxAheadDays?: number;
  /** Live-bar centre logo, in the league's DARK ink (the centre chip is
   *  near-white). Defaults to the ESPN league logo. */
  centerIcon?: string;
  /** Accent colour for this club's live bar. Omit to inherit the panel's. */
  accent?: string;
}

/** One club's UEFA Conference League row (Brann by default), from ESPN's
 *  per-team schedule for the qualifying and main-competition feeds. */
export interface ConferenceLeagueConfig {
  /** Heading above the row; empty by default. Set it for standalone use. */
  title?: string;
  /** Caption on the row itself. Default "<team> i Conference League". */
  label?: string;
  /** ESPN team id to follow. Default "620" (SK Brann). */
  teamId?: string;
  /** That team's ESPN name — its line is emphasised. Default "SK Brann". */
  team?: string;
  /** Re-poll interval in ms while a match is live. Default 30000. */
  updateInterval?: number;
  /** Re-poll interval in ms when no match is near. Default 1800000 (30 min). */
  idleInterval?: number;
  /** Seconds a result card takes to cross the row. Default 10. */
  marqueeSpeed?: number;
  /** Hide the row once the last European match is this old. Default 21 days. */
  resultsMaxAgeDays?: number;
  /** Live-bar center logo. Defaults to ESPN's Conference League logo. */
  centerIcon?: string;
  /** Accent colour for the live bar's score boxes. */
  accent?: string;
}

export interface WorldCupScorersConfig {
  /** Row heading (e.g. "Toppscorere"). */
  title?: string;
  /** How many top scorers to show. */
  count?: number;
  updateInterval?: number;
}
