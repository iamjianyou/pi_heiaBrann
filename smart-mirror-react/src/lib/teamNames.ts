/**
 * Map English team names from ESPN to Norwegian.
 * Used only for display; doesn't modify API data.
 */
const TEAM_TRANSLATIONS: Record<string, string> = {
  Argentina: "Argentina",
  Bolivia: "Bolivia",
  Paraguay: "Paraguay",
  Uruguay: "Uruguay",
  Brazil: "Brasil",
  Colombia: "Colombia",
  Venezuela: "Venezuela",
  Ecuador: "Ecuador",
  France: "Frankrike",
  Netherlands: "Nederland",
  Poland: "Polen",
  Austria: "Østerrike",
  England: "England",
  Serbia: "Serbia",
  Denmark: "Danmark",
  Slovenia: "Slovenia",
  Spain: "Spania",
  Italy: "Italia",
  Albania: "Albania",
  Ukraine: "Ukraina",
  Germany: "Tyskland",
  Switzerland: "Sveits",
  Belgium: "Belgia",
  Romania: "Romania",
  Portugal: "Portugal",
  "Bosnia and Herzegovina": "Bosnia og Hercegovina",
  Iceland: "Island",
  // Both spellings map to the same Norwegian name, and NORWEGIAN_KEYS is built
  // by overwrite — so the LAST one wins the reverse lookup and has to be the
  // one ESPN actually sends today, or "Tsjekkia" in config resolves to a name
  // no feed uses and silently matches nothing.
  "Czech Republic": "Tsjekkia",
  Czechia: "Tsjekkia",
  Croatia: "Kroatia",
  Norway: "Norge",
  Sweden: "Sverige",
  Finland: "Finland",
  Lithuania: "Litauen",
  Azerbaijan: "Aserbajdsjan",
  Russia: "Russland",
  Belarus: "Hviterussland",
  Turkey: "Tyrkia",
  Greece: "Hellas",
  Mexico: "Mexico",
  Canada: "Canada",
  USA: "USA",
  "Costa Rica": "Costa Rica",
  Panama: "Panama",
  Jamaica: "Jamaica",
  Honduras: "Honduras",
  "El Salvador": "El Salvador",
  Japan: "Japan",
  "South Korea": "Sør-Korea",
  China: "Kina",
  Australia: "Australia",
  "Saudi Arabia": "Saudi-Arabia",
  Iran: "Iran",
  Iraq: "Irak",
  Jordan: "Jordan",
  Palestine: "Palestina",
  "United Arab Emirates": "De forente arabiske emirater",
  Qatar: "Qatar",
  Oman: "Oman",
  Morocco: "Marokko",
  Algeria: "Algerie",
  Tunisia: "Tunisia",
  Egypt: "Egipt",
  Senegal: "Senegal",
  Ghana: "Ghana",
  Nigeria: "Nigeria",
  Cameroon: "Kamerun",
  Angola: "Angola",
  "South Africa": "Sør-Afrika",
  Kenya: "Kenya",
  "New Zealand": "New Zealand",
  Samoa: "Samoa",
  Fiji: "Fiji",
  "Solomon Islands": "Salomonøyene",
  "Papua New Guinea": "Papua Ny-Guinea",
  // Clubs ESPN spells without the Norwegian letters.
  "Bodo/Glimt": "Bodø/Glimt",
  Tromso: "Tromsø",
  Lillestrom: "Lillestrøm",
  // Clubs whose full name will not fit a match card beside a score
  // (--wc-card-w in styles/base.css): the short name everyone uses anyway.
  // Config may name them either way; isSameClub below knows both.
  Hamarkameratene: "HamKam",
  "Kristiansund BK": "Kristiansund",
  "Manchester United": "Man United",
  "Manchester City": "Man City",
  "Paris Saint-Germain": "PSG",
};

export function translateTeamName(englishName: string): string {
  return TEAM_TRANSLATIONS[englishName] ?? englishName;
}

/** Translate group labels (Group A → GRUPPE A). */
export function translateGroupLabel(groupLabel: string): string {
  return groupLabel.replace(/^Group\s+/, "GRUPPE ");
}

/**
 * Shape of a name before any language is resolved: lower case, prefix dropped,
 * ø/æ/å folded. ESPN writes "SK Brann" in one feed and "Brann" in another,
 * and "Bodo/Glimt" where config and the screen read "Bodø/Glimt".
 */
function rawKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/ø/g, "o")
    .replace(/æ/g, "ae")
    .replace(/å/g, "a")
    .replace(/^(sk|fk|ik|if)\s+/, "");
}

/**
 * Norwegian name -> the key of the English one ESPN sends, built from the table
 * above. It is what lets config name a side in the language the screen uses:
 * "Norge" and "Tyskland" find the feed's "Norway" and "Germany". Pairs that
 * differ only in ø/å ("Bodo/Glimt" / "Bodø/Glimt") already share a raw key,
 * so they are left out.
 */
const NORWEGIAN_KEYS: Record<string, string> = Object.fromEntries(
  Object.entries(TEAM_TRANSLATIONS)
    .map(([english, norsk]) => [rawKey(norsk), rawKey(english)])
    .filter(([no, en]) => no !== en),
);

/** Identity key for a club name, in either language. */
function clubKey(name: string): string {
  const key = rawKey(name);
  return NORWEGIAN_KEYS[key] ?? key;
}

/** True when two club names are the same side. Tolerates "SK Brann" / "Brann",
 *  "Bodo/Glimt" / "Bodø/Glimt", and "Norge" / "Norway". */
export function isSameClub(a: string, b: string): boolean {
  return clubKey(a) === clubKey(b);
}

/** True when a match is the given club's, on either side of it. */
export function involvesClub(
  m: { homeTeam: string; awayTeam: string },
  club: string,
): boolean {
  const target = clubKey(club);
  return clubKey(m.homeTeam) === target || clubKey(m.awayTeam) === target;
}
