import type { LowActivitySettings, SleepSettings } from "../types";

// =====================================================================
//  THE MIRROR'S SWITCHES — what you flip day to day, all in one place:
//  what is on screen, when it sleeps and when it idles.
//  Each module's own settings stay in its file under ./modules.
//  Days are 0=Sun 1=Mon … 6=Sat; times are the mirror's local time.
// =====================================================================

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
const WEEKEND = [6, 0];

// ----- What is on screen ---------------------------------------------
//   "all"     the whole mirror — normal. The Earth globe turns behind the
//             football panel and the clock and weather for about 5
//             minutes, then steps aside for 5: the Fløyen webcam takes the
//             first 2 of them (./modules/liveCam.ts; Ulriken is off for
//             now), then the background is black until the globe comes
//             back (`hiddenMs` in ./modules/earthGlobe.ts).
//   "globe"   only the Earth globe, full screen, up and turning the whole
//             time, through the low-activity hours too
//             (./modules/earthGlobe.ts). Without the Christmas greeting.
//   "webcam"  only the Fløyen webcam, full screen and non-stop, through
//             the low-activity hours too. Heavy for the Pi 3, which
//             decodes the 1080p stream the whole time (about 40 GB of data
//             a day): for looking at it, then back to "all".
//   "fireplace"  only the fire (peis), full screen and non-stop, without
//             sound (./modules/fireplace.ts). Never in "all": this mode
//             and the next are the only ways it is shown.
//   "fireplace+webcam"  the fire and the Fløyen webcam by turns, full
//             screen: the fire, with the webcam fading in over it on its
//             timer (5 minutes in every 10: :00–:05, :10–:15 …; `showMs`
//             and `everyMs` in ./modules/liveCam.ts), so they swap every 5
//             minutes, through the low-activity hours too.
//             The clock and the weather down the left come with the
//             webcam, never over the fire. The fire pauses under the
//             webcam, so the Pi 3 decodes one video at a time.
//   "photos"  only the photos of one album (a folder in src/assets/photos,
//             "xMasTeam" now), full screen, one at a time, each fading
//             into the next (./modules/photos.ts: the album, how long each
//             stays, random order or A to Z). Never in "all", and without
//             the Christmas greeting.
//   "fireplace+webcam+photos"  as "fireplace+webcam", and the photos
//             come over the fire on their own timer too, between the
//             webcam's turns: 2 minutes at :07 and :37 (`everyMs`,
//             `showMs`, `offsetMs` in ./modules/photos.ts). The fire
//             pauses under them, and the Christmas greeting steps aside.
//   "weather+webcam"  as "fireplace+webcam" with black where the fire
//             was: the clock and the weather down the left the whole time
//             from `WEATHER_FROM` below (with the rain cloud over them in
//             rain), the Christmas tree on the right, and the Fløyen webcam
//             behind them on its timer (5 minutes in every 10). No football
//             panel, no Pi box.
// The globe is only in "all" and "globe": never over the fire or the photos.
// The night sleep still applies to all eight. (../pi_nordboveien also has
// "trick": this mirror has no such module.)
export type ShowMode =
  | "all"
  | "globe"
  | "webcam"
  | "fireplace"
  | "fireplace+webcam"
  | "photos"
  | "fireplace+webcam+photos"
  | "weather+webcam";
export const SHOW: ShowMode = "weather+webcam";

// With "weather+webcam": the clock and the weather down the left (and the
// rain cloud over them) are off until this moment, local time, and come by
// themselves from then on. Until then: black, the Christmas tree (to 26
// December) and the webcam's turns. null = there the whole time.
export const WEATHER_FROM: string | null = "2027-01-01T00:00";

// ----- Night sleep: the screen goes dark and every module stops -------
// Black screen only: the Pi and the monitor stay on. Where it overlaps low
// activity, sleep wins. `enabled: false` keeps the mirror awake 24/7.
export const SLEEP: SleepSettings = {
  enabled: true,
  // Every day from 16:00 until 08:50 the next morning, football or not:
  // nothing runs, the screen is black. A window that runs past midnight
  // counts on the day it ends, so every day is listed. And all of Saturday
  // and Sunday: asleep from Friday 16:00 until Monday 08:50.
  windows: [
    { days: EVERY_DAY, start: "16:00", end: "08:50" },
    { days: WEEKEND, start: "00:00", end: "24:00" },
  ],
  // Earlier sleep on nights with no football to follow (`noFootballWindows`,
  // e.g. 21:00–06:30) has nothing to add while the window above starts at
  // 16:00, so there is none.
};

// ----- Low activity: nobody is in to watch ----------------------------
// Data refreshes slow to `updatesPerPeriod` spread across each window
// (football is exempt: live match feeds keep their pace). Off for now.
export const LOW_ACTIVITY: LowActivitySettings = {
  enabled: false,
  updatesPerPeriod: 2,
  windows: [
    // A window can take `skipDates: ["2026-12-24"]` to drop it on those
    // dates, or `onlyDates` to make it a one-off.
    // { days: [1, 2, 3, 4, 5], start: "09:00", end: "15:30" },
  ],
};
//cat ~/.local/state/smart-mirror/update.log
