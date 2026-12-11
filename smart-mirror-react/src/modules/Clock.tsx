import { useEffect, useState } from "react";
import moment, { momentInZone } from "../lib/moment";
import type { ClockConfig } from "../types";

interface Props {
  config: ClockConfig;
  language: string;
  timeFormat: 12 | 24;
}

const DEFAULTS = {
  displaySeconds: true,
  showPeriod: true,
  showDate: true,
  showTime: true,
  showWeek: false,
  dateFormat: "dddd, LL",
  showLunarDate: false
};

/** Digital clock with optional date, week and Chinese lunar date. */
export default function Clock({ config, language, timeFormat }: Props) {
  const c = { ...DEFAULTS, ...config };
  const [, setTick] = useState(0);

  useEffect(() => {
    const interval = c.displaySeconds ? 1000 : 1000 * 60;
    const timer = setInterval(() => setTick((t) => t + 1), interval);
    return () => clearInterval(timer);
  }, [c.displaySeconds]);

  // "now" in the configured timezone, then the per-instance locale.
  const now = momentInZone(config.timezone).locale(config.lang || language);

  const tf = config.timeFormat ?? timeFormat;
  const hoursMinutes = tf === 24 ? now.format("HH:mm") : now.format("h:mm");
  const seconds = c.displaySeconds ? now.format("ss") : null;
  const period = tf !== 24 && c.showPeriod ? now.format("A") : null;

  // With a lunar date (Wenzhou) or a place label (Bergen) the clock is laid
  // out the same way on both sides: the weekday beside the time, then the
  // date — the year small, the month and day big — and last the lunar date
  // or the place:
  //     星期三        05:29          23:02        星期二
  //           2026年 11月25日          2026年 11月24日
  //     十七  丙午年 十月              挪威时间
  // — the left column's the mirror image (styles/glass/columns.css). The dates are a small
  // part and a big one; so is a place with a space in it ("挪威 卑尔根"),
  // one without is all big. The weekday has its place by the time, so it
  // comes off the date.
  const place = config.place;
  const lunar = c.showLunarDate ? buildLunarDate(now) : null;
  // Or asked for outright (`stacked`): Bergen's Norwegian clock, which has
  // neither, laid out to mirror Wenzhou's across the screen.
  const stacked = !!lunar || !!place || !!config.stacked;
  let dateFormat = c.dateFormat;
  if (stacked) {
    dateFormat = dateFormat
      .replace(/dddd\s*,?\s*/g, "")
      .replace(/ddd\s*,?\s*/g, "")
      .replace(/^[,\s]+|[,\s]+$/g, "");
  }
  // The calendar date, cut after its year like the lunar one. A format
  // with no 年 in it stays whole, as the big part — unless it ends in the
  // year ("25. november 2026"), which then goes small after it, the way the
  // Chinese one's goes small before.
  const dateText = now.format(dateFormat);
  const yearEnd = stacked ? dateText.indexOf("年") + 1 : 0;
  const dateYear = dateText.slice(0, yearEnd);
  const dateDay = dateText.slice(yearEnd).trim();
  const yearAfter =
    stacked && yearEnd === 0 ? /^(.*\S)\s+(\d{4})$/.exec(dateText) : null;
  // The place the same way: "挪威 卑尔根" — before the first space small.
  const placeCut = place ? place.indexOf(" ") : -1;
  const placeSmall = placeCut > 0 ? place!.slice(0, placeCut) : "";
  const placeBig = placeCut > 0 ? place!.slice(placeCut + 1).trim() : place;

  // "星期四": the 星期 small and quiet, the day itself big, like the dates'
  // year and day. A weekday without the prefix ("torsdag") stays whole.
  const weekday = now.format("dddd");
  const weekdayDay = weekday.startsWith("星期") ? weekday.slice(2) : "";

  const timeRow = c.showTime && (
    <div className="time bright large light">
      {stacked && (
        <span className="time-weekday">
          {weekdayDay ? (
            <>
              <span className="time-weekday-prefix">星期</span>
              <span className="time-weekday-day">{weekdayDay}</span>
            </>
          ) : (
            weekday
          )}
        </span>
      )}
      <span className="time-main">
        {hoursMinutes}
        {/* Seconds as a raised superscript */}
        {seconds && <sup className="seconds dimmed">{seconds}</sup>}
        {period && <span className="period"> {period}</span>}
      </span>
    </div>
  );

  const dateLines = (
    <>
      {c.showDate && (
        <div className="date dimmed medium">
          {stacked && yearAfter ? (
            <>
              <span className="clock-big">{yearAfter[1]}</span>
              <span className="clock-small">{yearAfter[2]}</span>
            </>
          ) : stacked ? (
            <>
              {dateYear && <span className="clock-small">{dateYear}</span>}
              <span className="clock-big">{dateDay}</span>
            </>
          ) : (
            dateText
          )}
        </div>
      )}
      {lunar && (
        <div className="lunar-date normal medium">
          {lunar.year && <span className="clock-small">{lunar.year}</span>}
          {/* The month only: the day stands big beside it (clock-lunar-day). */}
          <span className="clock-big">{lunar.month}</span>
        </div>
      )}
      {!lunar && place && (
        <div className="clock-place normal medium">
          {placeSmall && <span className="clock-small">{placeSmall}</span>}
          <span className="clock-big">{placeBig}</span>
        </div>
      )}
    </>
  );

  // `lang` so the Chinese clock alone takes the handwriting (clock.css):
  // the font has no Latin letters for the Norwegian one.
  return (
    <div className={`clock${stacked ? " clock-stacked" : ""}`} lang={config.lang || language}>
      {stacked && timeRow}
      {/* The lunar day — 初一, 十五, the day the grandparents go by — big,
          under the weekday and beside the two date lines. */}
      {lunar ? (
        <div className="clock-dates">
          <div className="clock-lunar-day">{lunar.day}</div>
          <div className="clock-date-lines">{dateLines}</div>
        </div>
      ) : (
        dateLines
      )}
      {!stacked && timeRow}
      {c.showWeek && <div className="week dimmed medium">Week {now.week()}</div>}
    </div>
  );
}

// Traditional lunar-day names (初一 … 三十). Chrome/Electron's Intl chinese
// calendar returns the day as an Arabic numeral, so we map it ourselves.
const LUNAR_DAYS = [
  "初一", "初二", "初三", "初四", "初五", "初六", "初七", "初八", "初九", "初十",
  "十一", "十二", "十三", "十四", "十五", "十六", "十七", "十八", "十九", "二十",
  "廿一", "廿二", "廿三", "廿四", "廿五", "廿六", "廿七", "廿八", "廿九", "三十"
];

/** The Chinese lunar date, with the day in traditional form (18 → 十八), in
 *  its parts: the year ("丙午年"), the month ("十月", "闰六月") and the day
 *  ("十七"). */
function buildLunarDate(m: moment.Moment): { year: string; month: string; day: string } {
  const parts = new Intl.DateTimeFormat("zh-CN-u-ca-chinese", {
    year: "numeric",
    month: "long",
    day: "numeric"
  }).formatToParts(m.toDate());

  let month = "";
  let day = "";
  const whole = parts
    // "relatedYear" is emitted by the chinese calendar but absent from the TS
    // lib types, so compare as a string.
    .filter((part) => (part.type as string) !== "relatedYear")
    .map((part) => {
      if (part.type === "day") {
        const n = parseInt(part.value, 10);
        day = LUNAR_DAYS[n - 1] ?? part.value;
        return day;
      }
      if (part.type === "month") month = part.value;
      return part.value;
    })
    .join("");
  // "丙午年十月十七": the year runs to its 年.
  const cut = whole.indexOf("年") + 1;
  return { year: whole.slice(0, cut), month, day };
}
