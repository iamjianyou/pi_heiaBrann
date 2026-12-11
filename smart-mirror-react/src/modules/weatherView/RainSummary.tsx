// The line under the 24-hour table's header: when it rains.
import { type Hour, isRainHour, isSnowCode } from "./rain";

type SpellText = {
  from: (a: string) => string;
  fromTo: (a: string, b: string) => string;
  nowUntil: (b: string) => string;
  allDay: string;
  dry: string;
};

/** The same line when what comes is snow. */
const SNOW_TEXT: Record<"nb" | "zh" | "en", SpellText> = {
  nb: {
    from: (a) => `Snø fra ${a}`,
    fromTo: (a, b) => `Snø fra ${a} til ${b}`,
    nowUntil: (b) => `Snør nå · opphold fra ${b}`,
    allDay: "Snø hele døgnet",
    dry: "Opphold",
  },
  zh: {
    from: (a) => `${a} 起有雪`,
    fromTo: (a, b) => `${a} 起有雪，${b} 停`,
    nowUntil: (b) => `正在下雪 · ${b} 停`,
    allDay: "全天有雪",
    dry: "不会下雨",
  },
  en: {
    from: (a) => `Snow from ${a}`,
    fromTo: (a, b) => `Snow ${a}–${b}`,
    nowUntil: (b) => `Snowing · dry from ${b}`,
    allDay: "Snow all day",
    dry: "No rain",
  },
};

const RAIN_TEXT: Record<"nb" | "zh" | "en", SpellText> = {
  nb: {
    from: (a) => `Regn fra ${a}`,
    fromTo: (a, b) => `Regn fra ${a} til ${b}`,
    nowUntil: (b) => `Regner nå · opphold fra ${b}`,
    allDay: "Regn hele døgnet",
    dry: "Opphold",
  },
  zh: {
    from: (a) => `${a} 起有雨`,
    fromTo: (a, b) => `${a} 起有雨，${b} 停`,
    nowUntil: (b) => `正在下雨 · ${b} 停`,
    allDay: "全天有雨",
    dry: "不会下雨",
  },
  en: {
    from: (a) => `Rain from ${a}`,
    fromTo: (a, b) => `Rain ${a}–${b}`,
    nowUntil: (b) => `Raining · dry from ${b}`,
    allDay: "Rain all day",
    dry: "No rain",
  },
};

/**
 * The one line under the header that answers the question asked of an
 * hourly forecast: when does it rain? The header already names the span
 * ("Neste 24 timer"), so the line doesn't repeat it — a dry day is just
 * "Opphold". The first spell of rain in the table —
 * when it starts and when it stops — or that it is raining now, or that
 * there is none.
 */
export function RainSummary({
  hours,
  locale,
  hourText,
}: {
  hours: Hour[];
  locale: string;
  hourText: (iso: string) => string;
}) {
  if (hours.length === 0) return null;
  const lang = locale.startsWith("zh")
    ? "zh"
    : locale.startsWith("nb") || locale.startsWith("no") || locale.startsWith("nn")
      ? "nb"
      : "en";
  const start = hours.findIndex(isRainHour);
  if (start === -1) {
    return <div className="rain-summary dry">{RAIN_TEXT[lang].dry}</div>;
  }
  const stop = hours.findIndex((h, i) => i > start && !isRainHour(h));
  // Snow if most of the spell's hours are snow.
  const spell = hours.slice(start, stop === -1 ? undefined : stop);
  const snow =
    spell.filter((h) => isSnowCode(h.weatherCode)).length * 2 > spell.length;
  const tx = (snow ? SNOW_TEXT : RAIN_TEXT)[lang];
  let text: string;
  if (start === 0) {
    text = stop === -1 ? tx.allDay : tx.nowUntil(hourText(hours[stop].time));
  } else {
    text =
      stop === -1
        ? tx.from(hourText(hours[start].time))
        : tx.fromTo(hourText(hours[start].time), hourText(hours[stop].time));
  }
  return (
    <div className={`rain-summary${snow ? " snow" : ""}`}>
      <span
        className={`wi ${snow ? "wi-snowflake-cold" : "wi-umbrella"} rain-summary-icon`}
      />
      {text}
    </div>
  );
}
