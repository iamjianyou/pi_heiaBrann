import type { LowActivitySettings, SleepSettings } from "../types";

// =====================================================================
//  THE MIRROR'S SWITCHES — what you flip day to day, all in one place:
//  when it sleeps and when it idles.
//  Each module's own settings stay in its file under ./modules.
//  Days are 0=Sun 1=Mon … 6=Sat; times are the mirror's local time.
// =====================================================================

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

// ----- Night sleep: the screen goes dark and every module stops -------
// Black screen only: the Pi and the monitor stay on. Where it overlaps low
// activity, sleep wins. `enabled: false` keeps the mirror awake 24/7.
export const SLEEP: SleepSettings = {
  enabled: false,
  // Every night 22:00–06:30. A window that runs past midnight counts on the
  // day it ends, so every day is listed.
  windows: [{ days: EVERY_DAY, start: "22:00", end: "06:30" }],
  // An hour earlier, 21:00, on nights with no football to follow.
  noFootballWindows: [{ days: EVERY_DAY, start: "21:00", end: "06:30" }],
};

// ----- Low activity: nobody is in to watch ----------------------------
// Data refreshes slow to `updatesPerPeriod` spread across each window
// (football is exempt: live match feeds keep their pace). Off for now.
export const LOW_ACTIVITY: LowActivitySettings = {
  enabled: false,
  updatesPerPeriod: 3,
  windows: [
    // A window can take `skipDates: ["2026-12-24"]` to drop it on those
    // dates, or `onlyDates` to make it a one-off.
    // { days: [1, 2, 3, 4, 5], start: "09:00", end: "15:30" },
  ],
};
//cat ~/.local/state/smart-mirror/update.log
