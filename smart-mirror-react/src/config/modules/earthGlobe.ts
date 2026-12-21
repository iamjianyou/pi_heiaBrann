import type { ModuleDefinition } from "../../types";

// ===== The Earth, full screen (behind everything else) =====
// Copied from ../pi_nordboveien, with the same settings but for the places:
// Bergen, and on China only Wenzhou's dot and Shanghai with its clock (no
// other names, no provinces). A fix to the globe there usually applies here
// too (modules/EarthGlobe.tsx, modules/globe/).
// On this mirror with SHOW "all", behind the football panel and the left
// column, and alone with SHOW "globe" (switches.ts). Never over the fire or
// the photos.
const earthGlobe: ModuleDefinition = {
  // The globe in space, lit by the real sun of this minute: the day side
  // bright, the night side dark with its city lights. It spins steadily
  // west to east like the real Earth — never backwards, never resting —
  // with a pin and the local time on Bergen and Shanghai as each comes
  // round, so the wall shows where we are and when it is.
  // Listed before the webcam in config/index.ts, so the webcam draws over
  // it in its turns.
  module: "earthglobe",
  position: "fullscreen_below",
  config: {
    // Bergen: home for this mirror, `highlight`: a pulsing gold beacon, the
    // name in gold, and the local date and time beside it. A place without
    // `highlight` is a small red pin; one without a `timeZone` shows its
    // name without a clock.
    places: [
      {
        name: "Bergen",
        lat: 60.39,
        lon: 5.32,
        timeZone: "Europe/Oslo",
        highlight: true,
      },
      // On China, two places and no others: no other cities, no provinces
      // (../pi_nordboveien writes them all).
      // Wenzhou: its gold beacon alone, no text. The empty name, with no
      // pinyin, clock or note, leaves the label empty and taking no room
      // (on ../pi_nordboveien it has its name, its clock and "Her bor YeYe
      // og NaiNai").
      { name: "", lat: 28.0, lon: 120.67, highlight: true },
      // Shanghai: a small red pin, its name in gold, and the date and time
      // there under it. It comes in as the globe leans in on China (zoom 3);
      // drop `minZoom` to have it on the whole globe too.
      {
        name: "上海",
        pinyin: "Shànghǎi",
        lat: 31.23,
        lon: 121.47,
        timeZone: "Asia/Shanghai",
        minZoom: 3,
      },
    ],
    radius: 0.34, // of screen height — raise for a bigger Earth
    // The spin itself: one revolution in 305s. The ordinary pace is about
    // 3 degrees a second — a drift you notice only if you watch for it —
    // with roughly two minutes set aside for space. The longer turn gives
    // the return leg time to show the same landmarks without speeding up
    // the ordinary globe. `turns` below sets how many revolutions a visit is.
    secondsPerTurn: 305,
    // A whole turn a visit: about 5 minutes, the whole
    // world every time: China, the routes, the flight out into space and
    // home, Bergen, the Atlantic and the Pacific. The rotation runs off
    // the clock and a visit is a whole turn, so every visit opens facing
    // 180° over the Pacific, far from the flight, which always plays
    // through from the Earth to the edge of the universe and back, never
    // cut off by the end of a visit. At a quarter of a turn (about a
    // minute) the visits showed the same quarter of the world each time,
    // and the flight was always split across two of them, five minutes
    // apart.
    turns: 1,
    // Then the globe steps aside for five minutes: the Fløyen webcam
    // (liveCam.ts) takes the first two of them — with the globe on the
    // mirror it plays in its gaps, not on its own 15-minute timer — and
    // the other three are the black background, the football panel and
    // the clock and weather on their own (../pi_nordboveien has its photos
    // there). This is the GAP, not the cycle — so the spin speed above can
    // change without changing the gap. The cycle is about 10 minutes:
    // about 5 of globe, 5 of webcam (its `showMs` in ./liveCam.ts fills the
    // gap; a shorter one leaves black after it). Its WebGL loop stops while
    // it is away.
    hiddenMs: 5 * 60 * 1000,
    viewLat: 25, // tipped north so Norway reads
    // The clouds are today's real ones, fetched every two hours from the
    // weather satellites (lib/liveClouds), and the city lights breathe a
    // little on the night side. Either false for a still picture.
    liveClouds: true,
    // As little cloud as the globe draws, so the land and the shape of
    // every country read clearly. The satellite map paints land light
    // grey even under a clear sky (the Sahara reads about 0.7) and cold
    // winter ground near white, so anything higher lays a white sheet
    // over Europe — 0.45 did. At 0 only the brightest weather systems
    // are left, as a faint veil. 1 is everything the satellites see.
    cloudCover: 0,
    // City lights held still: real ones do not pulse, and the breathing
    // patches read as blocks. True brings it back.
    shimmer: false,
    // The land under a FULL moon overhead: 0 = black between the lights,
    // 1 = nearly day. The real Moon scales it — where it is up, and by
    // its phase — so most nights the dark side is dark, with the city
    // lights and a thin line round the coasts to keep its shape. Kept
    // low, so even a full moon's night reads as night beside the day.
    nightLand: 0.18,
    // The lighting: mountains that catch the sun (0 = flat, 2 = dramatic),
    // the sun glinting off the sea, and clouds with shadows under them.
    // In the zoom on the homes the mountains stand up in 3D, drawn 4x as
    // tall, lit from wherever the sun really is and throwing long
    // shadows when it is low (all day in a Bergen winter). If the Pi
    // stutters in that zoom, 0 here turns it off.
    relief: 1,
    glint: true,
    cloudShadows: true,
    // China's outline in fine gold, so its shape reads at a glance —
    // the land borders too, which the coastline cannot show — with
    // Taiwan, Hainan and the nine dashes in the South China Sea.
    chinaBorder: true,
    // The land map of the current month — snow over Norway in winter.
    seasonal: true,
    // The land at 4096x2048, plus the 500 m detail round the two homes,
    // day and night (EarthGlobe's INSETS), which keeps the zoom below
    // sharp, and their terrain for the 3D mountains. (The world's city
    // lights stay 2048, and the clouds at this low cloudCover — see
    // bigClouds.) About 240 MB of GPU memory; if the Pi cannot take it
    // the globe steps down by itself ("high": land only at 4096 and no
    // detail — the zoom goes soft and flat — then "standard": everything
    // at 2048). Set either here to force it.
    detail: "ultra",
    // The globe leans in on the two homes as they come round, and on the
    // flight routes between them, and eases back out as they pass — the
    // zoom, the tilt and the pace all change together, gently, over
    // `width` degrees either side. Where two overlap they share the view,
    // so Norway, the routes and China read as one long lean-in. Between
    // the routes and Bergen it flies out into space and back.
    focus: [
      // Wenzhou: well in — the Zhejiang coast, the Yangtze delta and
      // Taiwan across the screen, on the sharp 500 m map with the
      // mountains standing up in 3D — and the turn drops to a third of
      // its pace. Centred on Wenzhou itself (28°N 120.67°E), though no
      // pin or name is drawn there on this mirror.
      { lon: 120.67, width: 55, zoom: 5, slow: 3, viewLat: 28 },
      // The flight routes between Europe and China (`flights` below):
      // over Russia and Central Asia, 40–60°N. Held in as close as the
      // two homes, tipped north so both corridors sit below the football
      // panel, and a touch slower, so the aircraft on them are not missed.
      { lon: 60, width: 50, zoom: 1.6, slow: 1.5, viewLat: 47 },
      // Then the camera leaves the Earth (`spaceFlight`) and pulls back and
      // back — past the Moon, the planets where they are today, the
      // nearest stars, up out of the Milky Way and through the galaxies to
      // the edge of all that can be seen — and glides home to Bergen, the
      // globe already leaning in on it as it lands (globe/spaceFlight.ts).
      // `flightRoad` is where on the turn: it leaves with 48°E facing us,
      // is furthest out at 32°E and home by 18°E. The globe turns west, so
      // the flight can only come home to what lies just west of where it
      // left: leaving over the Pacific, as on the Wenzhou mirror, it would
      // land on China. `slow` gives the flight about 74s out and 61s
      // home; `viewLat` keeps the routes' tilt, so the Earth does not
      // tip as it falls away.
      {
        lon: 33,
        width: 18,
        slow: 30,
        viewLat: 47,
        spaceFlight: true,
        flightRoad: [48, 32, 18],
      },
      // Bergen: as deep — southern Norway, the fjords, Denmark and the
      // British Isles, the mountains in 3D throwing long shadows when
      // the sun is low — the turn a touch slower.
      { lon: 5.32, width: 45, zoom: 5, slow: 1.5, viewLat: 60.39 },
      // The Pacific: not much to see on the Earth, so it draws right
      // back to a small globe and the sky opens very wide — the Sun,
      // Moon and planets all together, with the Earth in its place
      // among them. The turn keeps its ordinary pace here.
      { lon: -160, width: 80, zoom: 0.3, skyWide: 3.5 },
    ],
    // Real flights between Europe and China, both ways, where they are
    // this minute (lib/flights): Copenhagen and Frankfurt to Beijing and
    // Shanghai. And every flight between Bergen and those two hubs, both
    // ways, so the last leg home shows too.
    //
    // Behind each aircraft is the path it has REALLY flown, from
    // OpenSky's track and every position heard since — solid where it was
    // heard, dashed across a stretch where nobody heard it. Ahead of it
    // is a dotted line: no flight plan is public, so that is the
    // corridor its airline is known to use (`corridors` below), and the
    // line it is carried along, drawn dimmer, while out of earshot.
    //
    // They are found by callsign on adsb.fi and adsb.lol, and by
    // OpenSky's list (every 20 minutes), then tracked in real time, a
    // fresh position every 20 seconds or so. All three are free and need
    // no account; there is nothing to pay and no key to expire.
    // `callsign` is the ICAO one the aircraft transmits; the label is the
    // flight and where it left from. A flight that is not in the air is
    // simply not drawn.
    flights: {
      // Under each label: how long until it lands, and the local time it
      // will — "2t 40m · 06:05" — so the arrival clock is Shanghai's for
      // a flight bound there and Copenhagen's for one bound home.
      airports: {
        CPH: {
          name: "København",
          lat: 55.6179,
          lon: 12.656,
          timeZone: "Europe/Copenhagen",
        },
        FRA: {
          name: "Frankfurt",
          lat: 50.0333,
          lon: 8.5706,
          timeZone: "Europe/Berlin",
        },
        PVG: {
          name: "Shanghai",
          lat: 31.1434,
          lon: 121.805,
          timeZone: "Asia/Shanghai",
        },
        PEK: {
          name: "Beijing",
          lat: 40.0801,
          lon: 116.585,
          timeZone: "Asia/Shanghai",
        },
        BGO: {
          name: "Bergen",
          lat: 60.2934,
          lon: 5.2181,
          timeZone: "Europe/Oslo",
        },
      },
      // Every flight between Bergen and Copenhagen, either way and on any
      // airline (SAS and Norwegian): found live in a circle of sky over the
      // Skagerrak, which holds the whole route (lib/flights asks for no
      // more than about 800 km), each aircraft kept if adsbdb says that is
      // its route. Frankfurt is too far for one circle, so its Lufthansa
      // flights are named in `list` instead.
      between: [["BGO", "CPH"]],
      // OpenSky is only asked about the sky east of 20°E — Eastern Europe,
      // Russia, Central Asia and China — where it hears what the others
      // cannot. The whole world is ten times the size, and OpenSky often
      // stalls part-way through sending it. Over Western Europe the
      // flights are found and followed by adsb.fi and adsb.lol instead.
      openSkyBox: [20, 20, 70, 130],
      // The two ways between Europe and China, as [lat, lon] waypoints,
      // west to east (each is flown both ways). They are not the same
      // because the airlines are not allowed the same sky:
      corridors: {
        // European airlines (Lufthansa) may not overfly Russia and
        // keep clear of Ukraine: Hungary, Romania, across the Black Sea
        // south of Crimea, Georgia, Baku, over the Caspian, Uzbekistan,
        // Kazakhstan by Almaty, and into China at Ürümqi.
        south: [
          [47.0, 18.0],
          [45.0, 25.0],
          [42.8, 30.5],
          [42.0, 38.7],
          [41.7, 45.0],
          [40.5, 50.5],
          [41.5, 60.5],
          [42.5, 69.5],
          [43.4, 77.0],
          [43.9, 87.5],
          [42.8, 93.5],
        ],
        // Chinese airlines (Air China, China Eastern) do cross Russia,
        // but go round Ukraine and Belarus to the north: up the Baltic,
        // over Estonia, north of Moscow, Siberia, Mongolia.
        north: [
          [55.6, 16.5],
          [57.3, 21.0],
          [58.5, 26.5],
          [58.0, 40.0],
          [56.5, 65.0],
          [53.6, 87.5],
          [47.5, 107.0],
        ],
      },
      // Their timetable (winter 2026/27, from 25 Oct 2026 to the end of
      // March), local times at each end: with it a flight is drawn even
      // while nobody can hear it, placed by the clock along its way and
      // dimmed, until it is heard and the real position takes over. Check
      // the times when the airlines change their timetables, at the end of
      // March and of October. Gone, and taken out: Lufthansa's Frankfurt–
      // Beijing (LH720/721, ended Oct 2024; Lufthansa flies Beijing from
      // Munich now) and SAS's Copenhagen–Shanghai and –Beijing (SK995–998,
      // ended 2022–2024).
      list: [
        // Lufthansa, Frankfurt–Shanghai, both ways, daily.
        {
          callsign: "DLH728",
          label: "LH728 Frankfurt → Shanghai",
          from: "FRA",
          to: "PVG",
          via: "south",
          departs: "15:10",
          arrives: "10:05",
        },
        {
          callsign: "DLH729",
          label: "LH729 Shanghai → Frankfurt",
          from: "PVG",
          to: "FRA",
          via: "south",
          departs: "11:55",
          arrives: "18:50",
        },
        // Air China and China Eastern, Frankfurt–Shanghai, daily.
        {
          callsign: "CCA936",
          label: "CA936 Frankfurt → Shanghai",
          from: "FRA",
          to: "PVG",
          via: "north",
          departs: "18:40",
          arrives: "12:40",
        },
        {
          callsign: "CCA935",
          label: "CA935 Shanghai → Frankfurt",
          from: "PVG",
          to: "FRA",
          via: "north",
          departs: "11:05",
          arrives: "16:35",
        },
        {
          callsign: "CES220",
          label: "MU220 Frankfurt → Shanghai",
          from: "FRA",
          to: "PVG",
          via: "north",
          departs: "13:35",
          arrives: "07:25",
        },
        {
          callsign: "CES219",
          label: "MU219 Shanghai → Frankfurt",
          from: "PVG",
          to: "FRA",
          via: "north",
          departs: "00:45",
          arrives: "05:45",
        },
        // Air China, Frankfurt–Beijing, twice daily.
        {
          callsign: "CCA932",
          label: "CA932 Frankfurt → Beijing",
          from: "FRA",
          to: "PEK",
          via: "north",
          departs: "19:15",
          arrives: "11:45",
        },
        {
          callsign: "CCA931",
          label: "CA931 Beijing → Frankfurt",
          from: "PEK",
          to: "FRA",
          via: "north",
          departs: "13:25",
          arrives: "17:15",
        },
        {
          callsign: "CCA966",
          label: "CA966 Frankfurt → Beijing",
          from: "FRA",
          to: "PEK",
          via: "north",
          departs: "13:15",
          arrives: "05:45",
        },
        {
          callsign: "CCA965",
          label: "CA965 Beijing → Frankfurt",
          from: "PEK",
          to: "FRA",
          via: "north",
          departs: "02:30",
          arrives: "06:15",
        },
        // Air China, Copenhagen–Beijing: every day but Wednesday, going by the
        // flights flown since 25 Oct (the filed timetable says Mon, Tue, Thu,
        // Sat, Sun only — if a Friday flight never shows up, drop the 5).
        {
          callsign: "CCA878",
          label: "CA878 København → Beijing",
          from: "CPH",
          to: "PEK",
          via: "north",
          departs: "18:00",
          arrives: "09:55",
          days: [0, 1, 2, 4, 5, 6],
        },
        {
          callsign: "CCA877",
          label: "CA877 Beijing → København",
          from: "PEK",
          to: "CPH",
          via: "north",
          departs: "12:55",
          arrives: "16:00",
          // December's Beijing departures run on Wednesday instead of Friday.
          days: [0, 1, 2, 3, 4, 6],
        },
        // Lufthansa, Frankfurt–Bergen, both ways: found by callsign and
        // drawn only once heard, which over Norway, Denmark and Germany is
        // from the moment it takes off. No timetable, on purpose: the ones
        // published for this winter disagree, and a wrong one would draw a
        // plane that is not there. These four are the callsigns adsbdb has
        // on the route (LH872 flies to Kuusamo in the winter).
        {
          callsign: "DLH874",
          label: "LH874 Frankfurt → Bergen",
          from: "FRA",
          to: "BGO",
        },
        {
          callsign: "DLH875",
          label: "LH875 Bergen → Frankfurt",
          from: "BGO",
          to: "FRA",
        },
        {
          callsign: "DLH876",
          label: "LH876 Frankfurt → Bergen",
          from: "FRA",
          to: "BGO",
        },
        {
          callsign: "DLH877",
          label: "LH877 Bergen → Frankfurt",
          from: "BGO",
          to: "FRA",
        },
      ],
    },
  },
};

export default earthGlobe;
