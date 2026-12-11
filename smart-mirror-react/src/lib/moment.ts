// Central moment instance for the whole app.
//
// The "moment-with-locales" build is deliberate: importing locales separately
// ("moment/locale/nb") breaks under Vite/esbuild dev pre-bundling, where each
// locale chunk inlines its own moment and registers on another instance.
// Timezones go through Intl (see momentInZone), so no moment-timezone.
import moment from "moment/min/moment-with-locales";

// Keep "en" as the global default; individual modules opt into their own locale.
moment.locale("en");

if (!moment.locales().includes("nb") || !moment.locales().includes("zh-cn")) {
  // eslint-disable-next-line no-console
  console.warn("[moment] locale data failed to register:", moment.locales());
}

/**
 * A moment for `instant` as wall-clock time in an IANA timezone (e.g.
 * "Asia/Shanghai"); no argument means local time. Read with Intl and rebuilt
 * as a local moment, so locale-aware formatting works without moment-timezone.
 */
export function momentInZone(timezone?: string, instant: Date = new Date()) {
  if (!timezone) return moment(instant);

  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  })
    .formatToParts(instant)
    .reduce<Record<string, string>>((acc, p) => {
      acc[p.type] = p.value;
      return acc;
    }, {});

  // Intl can emit "24" for midnight in hour12:false mode — normalize to 0.
  const hour = Number(parts.hour) % 24;

  return moment([
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    hour,
    Number(parts.minute),
    Number(parts.second)
  ]);
}

export default moment;
