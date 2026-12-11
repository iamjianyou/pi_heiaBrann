import type { ModuleDefinition } from "../../types";

// ===== Bergen: 90-minute rain nowcast (left column) =====
const norwayRainNowcast: ModuleDefinition = {
  // YR's "nedbørsvarsel" for the next 90 minutes. Nordics only, and silent
  // when the next 90 minutes are dry.
  module: "precipnowcast",
  position: "top_left",
  header: "90 min nedbørsvarsel",
  config: {
    lat: 60.3553,
    lon: 5.2178,
  },
};

export default norwayRainNowcast;
