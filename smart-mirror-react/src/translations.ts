// Weather label translations, per module instance (`lang` config), falling
// back to English. Values support {variable} placeholders.
export type TranslationSet = Record<string, string>;

export const translations: Record<string, TranslationSet> = {
  en: {
    // Under the two figures of the weather now (weatherView/Current): the
    // feels-like one, big, and the air's beside it.
    FEELS_LABEL: "feels like",
    AIR_LABEL: "air",
    HUMIDITY: "Humidity",
    WIND: "Wind",
    SUNRISE: "Sunrise",
    SUNSET: "Sunset",
    LOADING: "Loading weather …",
    // The speed is drawn inside the wind symbol, so only the unit appears here.
    WIND_LINE: "Wind {dir} ({unit})",
    // In a strong wind the gusts follow the direction (weatherView/Current).
    WIND_FROM: "Wind {dir}",
    WIND_GUST: "gusts {gust} {unit}",
    // 8-point compass; FROM wraps whichever direction name applies.
    FROM: "from {dir}",
    DIR_N: "north",
    DIR_NE: "north east",
    DIR_E: "east",
    DIR_SE: "south east",
    DIR_S: "south",
    DIR_SW: "south west",
    DIR_W: "west",
    DIR_NW: "north west",
    // Big under the place name while it rains or snows (weatherView/Current).
    FALLING_RAIN: "Rain",
    FALLING_SNOW: "Snow",
    // Over the core of the day above the ten days (weatherView/Forecast):
    // today's, or tomorrow's once today's is over.
    CORE_TODAY: "Today {from} – {to}",
    CORE_TOMORROW: "Tomorrow {from} – {to}",
    // And over the days under it.
    DAYS_AHEAD: "Next {days} days"
  },
  nb: {
    FEELS_LABEL: "føles som",
    AIR_LABEL: "lufta",
    HUMIDITY: "Luftfuktighet",
    WIND: "Vind",
    SUNRISE: "Soloppgang",
    SUNSET: "Solnedgang",
    LOADING: "Laster vær …",
    WIND_LINE: "Vind {dir} ({unit})",
    WIND_FROM: "Vind {dir}",
    WIND_GUST: "kast {gust} {unit}",
    FROM: "fra {dir}",
    DIR_N: "nord",
    DIR_NE: "nordøst",
    DIR_E: "øst",
    DIR_SE: "sørøst",
    DIR_S: "sør",
    DIR_SW: "sørvest",
    DIR_W: "vest",
    DIR_NW: "nordvest",
    FALLING_RAIN: "Regn",
    FALLING_SNOW: "Snø",
    CORE_TODAY: "I dag {from} – {to}",
    CORE_TOMORROW: "I morgen {from} – {to}",
    DAYS_AHEAD: "Neste {days} dager"
  },
  fr: {
    FEELS_LABEL: "ressenti",
    HUMIDITY: "Humidité",
    WIND: "Vent",
    SUNRISE: "Lever",
    SUNSET: "Coucher",
    LOADING: "Chargement de la météo …",
    WIND_LINE: "Vent {dir} ({unit})"
  },
  "zh-cn": {
    FEELS_LABEL: "体感",
    AIR_LABEL: "气温",
    HUMIDITY: "湿度",
    WIND: "风速",
    SUNRISE: "日出",
    SUNSET: "日落",
    LOADING: "正在加载天气 …",
    WIND_LINE: "{dir} ({unit})",
    WIND_FROM: "{dir}",
    WIND_GUST: "阵风 {gust} {unit}",
    // Chinese names the wind itself ("东南风"), so it is one phrase.
    FROM: "{dir}风",
    DIR_N: "北",
    DIR_NE: "东北",
    DIR_E: "东",
    DIR_SE: "东南",
    DIR_S: "南",
    DIR_SW: "西南",
    DIR_W: "西",
    DIR_NW: "西北",
    FALLING_RAIN: "雨",
    FALLING_SNOW: "雪",
    CORE_TODAY: "今天 {from} – {to}",
    CORE_TOMORROW: "明天 {from} – {to}",
    DAYS_AHEAD: "未来 {days} 天"
  }
};

/**
 * Translate a key for the given language, substituting {variables}.
 * Falls back to English, then to the raw key.
 */
export function translateKey(
  lang: string,
  key: string,
  variables: Record<string, string | number> = {}
): string {
  const set = translations[lang.toLowerCase()] ?? translations.en;
  const template = set[key] ?? translations.en[key] ?? key;
  return template.replace(/{([^}]+)}/g, (_, name: string) =>
    name in variables ? String(variables[name]) : `{${name}}`
  );
}
