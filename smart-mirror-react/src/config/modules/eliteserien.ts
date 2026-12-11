import type { ModuleDefinition } from "../../types";

// ===== Eliteserien (Norwegian top division) — reuses the World Cup UI =====
const eliteserien: ModuleDefinition = {
  module: "worldcupmatches",
  position: "top_center",
  // TESTING: football panel off. Delete this line to bring it back.
  disabled: true,
  config: {
    title:
      "ELITESERIEN 2026 · NATIONS LEAGUE · UEFA CONFERENCE & CHAMPIONS LEAGUE",
    league: "nor.1", // ESPN Eliteserien slug
    updateInterval: 30000, // poll every 30s while a match is live
    maxUpcoming: 8,
    maxFinished: 4,
    // "Kommende kamper" carousel row — set true to bring it back.
    showUpcomingCarousel: false,
    // Nations League gets a swimlane of its own, taking the rotation slot
    // "Kommende kamper" would have: Norway's NL fixtures leave "Neste
    // kamper denne uken" and the two rows now alternate. `label` must
    // match the `extraTeams` entry's label below. Remove this to fold the
    // NL fixtures back in with the rest.
    competitionLane: {
      label: "NL", // must match the `extraTeams` entry's label below
      title: "NATIONS LEAGUE",
      // With `slug` the lane reads the whole competition, so every nation's
      // fixtures show — not just the ones Norway are in. Drop it and the
      // lane falls back to Norway's matches alone.
      slug: "uefa.nations",
      // The sides worth a card. The competition is 54 nations across four
      // divisions and a matchday puts two dozen games up at once, nearly
      // all between teams nobody here follows. A match qualifies if EITHER
      // side is on this list, so Kroatia or Tsjekkia still turn up — but
      // only when one of these nine is playing them.
      teams: [
        "Norge",
        "Danmark",
        "Sverige",
        "Tyskland",
        "Spania",
        "Portugal",
        "England",
        "Frankrike",
        "Italia",
      ],
      // Today's kickoffs are held still on the left, Norge's leading them;
      // every later fixture scrolls behind in date order — Norge's too,
      // until its own matchday comes round.
      pinTeams: ["Norge"],
      maxCards: 12,
      // No `holdMs`: the lane takes the panel's `rotateMs` like every other
      // view. Add one (e.g. 30000) to give the competition the longer look.
      // No results lane of its own: "Nylig spilt" is full width now and
      // carries every result, Norge's pinned first. To give the results a
      // turn in this row again, add
      //   resultsTitle: "NATIONS LEAGUE · SISTE RESULTATER",
    },
    // Its speed when enabled: seconds per card, so higher = slower drift.
    marqueeSpeed: 10,
    // How long each view holds the rotating row — the club row and the
    // Nations League lane alike, 10s each.
    rotateMs: 10000,
    // The Nations League lane only takes turns with the club row when its
    // next match is within 3 days (or one is on). Further off — a week
    // away, or the next window in March — the row stays on the club
    // matches and stops switching.
    rotateWithinDays: 3,
    // On a match day, today's kickoffs as big preview cards — the names
    // large, the flags in diamonds, "I dag 20:45" — over both rows for a
    // few seconds each turn of the rotation, then back to the rows.
    // To see it now, any day, for a window of your choosing:
    //   VITE_PREVIEW_TEST="$(date -v+1M +%H:%M),$(date -v+3M +%H:%M)" npm start
    // Inside that window it holds the panel (the next fixtures standing
    // in when none is today); outside it, the rows rotate as normal.
    // OFF for now (25 Nov 2026), until asked for again — uncomment the line
    // below to bring the "Dagens kamper" cards back.
    // todayPreview: { holdMs: 8000 },
    // Eliteserien logo in the live bar's center (transparent vector in public/).
    centerIcon: "/eliteserien.svg",
    // Eliteserien blue accent (score boxes / AVSPARK) instead of WC mint.
    accent: "#1a56b8",
    // showScorers defaults off for domestic leagues (WC-only feed).

    // Which sides are worth breaking a quiet window for
    // (settings.lowActivity). BEWARE the empty list: it does NOT mean "no
    // exceptions" — it means EVERY match is one, so nothing football here
    // is ever throttled, whoever is playing. That is the setting now, and
    // it matches LeagueTable and ConferenceLeague, which have always
    // counted any match in their feed.
    //
    // The rule applies to the `extraTeams` feeds too, so a Nations League
    // night runs at full cadence whether or not Norway are in it — which
    // matters because a 20:45 kickoff sits inside the 20:00–00:00 window.
    //
    // To narrow it again, list the sides as ESPN spells them in the raw
    // feed, not as the screen shows them: "Norway" (not "Norge"),
    // "Bodø/Glimt", "SK Brann", "Viking FK".
    liveExceptionTeams: [],

    // The Eliteserien table is off for now, so "Nylig spilt" gets the
    // full width. Set true (or delete the line) to bring "Stillingen" back.
    showStandings: false,

    // Brann in the Conference League: the broadcast live bar plus a line
    // saying where the campaign stands between rounds. Remove to drop both.
    conference: {
      teamId: "620", // SK Brann
      team: "SK Brann",
      updateInterval: 30000, // poll every 30s while the match is live
      accent: "#e30613", // Brann red
    },

    // Norwegian clubs in Europe, folded into the two rows above and tagged
    // with the competition. Both feeds of a competition are read, so a club
    // is followed from the qualifiers into the league phase.
    // resultsMaxAgeDays: 30 (not the default 14) spans a whole qualifying
    // campaign, so "Nylig spilt" carries the run as one piece.

    extraTeams: [
      {
        // Norway in the UEFA Nations League — the one national-team entry
        // here, and it works exactly like the club ones: the fixtures fall
        // into "Neste kamper denne uken", the live bar comes up at kickoff,
        // and the result drops into "Nylig spilt" when the whistle goes.
        teamId: "464", // Norge (herrelandslaget)
        slugs: ["uefa.nations"],
        label: "NL",
        // A group runs Sep→Nov with a month between windows, so results
        // stay up longer than a club's fortnight.
        resultsMaxAgeDays: 30,
        accent: "#ba0c2f", // Norwegian flag red
      },
      {
        teamId: "2980", // Bodø/Glimt
        slugs: ["uefa.champions_qual", "uefa.champions"],
        label: "CL",
        resultsMaxAgeDays: 30,
      },
      {
        // No `accent`, so the bar keeps the panel blue like Glimt's — the
        // two CL clubs read alike and Brann's red marks an ECL night.
        teamId: "510", // Viking FK
        slugs: ["uefa.champions_qual", "uefa.champions"],
        label: "CL",
        resultsMaxAgeDays: 30,
      },
      // The big clubs, and only when two of them meet: Real Madrid,
      // Barcelona, PSG, Manchester City and Manchester United against one
      // another — a card once the match is within the five weeks ahead, the
      // live bar while it is on, the result after. Bodø/Glimt against any of
      // them needs nothing here: Glimt's entry above already takes every
      // Champions League match it plays.
      // Each pairing is read from ONE entry only (a club lists just the
      // clubs after it in that order), since a match two entries found
      // would be drawn twice. ESPN ids: Real Madrid 86, Barcelona 83,
      // PSG 160, Man City 382, Man United 360.
      {
        // The Champions League, which all five are in this season (Man City
        // at Barcelona, 8 December 2026, is the first of it).
        teamId: "86", // Real Madrid
        against: ["83", "160", "382", "360"], // Barça, PSG, City, United
        slugs: ["uefa.champions"],
        label: "CL",
      },
      {
        teamId: "83", // Barcelona
        against: ["160", "382", "360"], // PSG, City, United
        slugs: ["uefa.champions"],
        label: "CL",
      },
      {
        teamId: "160", // Paris Saint-Germain
        against: ["382", "360"], // City, United
        slugs: ["uefa.champions"],
        label: "CL",
      },
      {
        teamId: "382", // Manchester City
        against: ["360"], // Manchester United
        slugs: ["uefa.champions"],
        label: "CL",
      },
      {
        // El Clásico at home: La Liga (next: 9 May 2027, at the Bernabéu)…
        teamId: "86", // Real Madrid
        against: ["83"], // Barcelona
        slugs: ["esp.1"],
        label: "LALIGA",
      },
      {
        // …the Copa del Rey…
        teamId: "86", // Real Madrid
        against: ["83"], // Barcelona
        slugs: ["esp.copa_del_rey"],
        label: "COPA",
      },
      {
        // …and the Supercopa in January. Its badges are named here, as ESPN
        // keeps no white-ink one where the others are (LEAGUE_LOGOS in
        // modules/WorldCupMatches.tsx).
        teamId: "86", // Real Madrid
        against: ["83"], // Barcelona
        slugs: ["esp.super_cup"],
        label: "SUPERCOPA",
        logo: "https://a.espncdn.com/guid/f3ea21b4-d55a-317d-9e8e-6dfd6cd7963a/logos/default-dark.png",
        centerIcon: "https://a.espncdn.com/i/leaguelogos/soccer/500/431.png",
      },
      {
        // The Manchester derby: the Premier League (next: 20 March 2027, at
        // the Etihad)…
        teamId: "382", // Manchester City
        against: ["360"], // Manchester United
        slugs: ["eng.1"],
        label: "PL",
      },
      {
        // …the FA Cup…
        teamId: "382", // Manchester City
        against: ["360"], // Manchester United
        slugs: ["eng.fa"],
        label: "FA CUP",
      },
      {
        // …and the League Cup.
        teamId: "382", // Manchester City
        against: ["360"], // Manchester United
        slugs: ["eng.league_cup"],
        label: "LIGACUP",
      },
      {
        teamId: "620", // SK Brann
        slugs: ["uefa.europa.conf_qual", "uefa.europa.conf"],
        label: "ECL",
        resultsMaxAgeDays: 30,
        // Brann red on the live bar's score boxes.
        accent: "#e30613",
      },
    ],
  },
};

export default eliteserien;
