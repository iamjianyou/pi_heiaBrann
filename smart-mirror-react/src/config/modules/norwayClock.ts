import type { ModuleDefinition } from "../../types";

// ===== Bergen: clock (top of the left column) =====
const norwayClock: ModuleDefinition = {
  module: "clock",
  position: "top_left",
  config: {
    lang: "nb",
    dateFormat: "dddd D. MMMM YYYY",
    // The time first with the weekday beside it at the pane's inner edge,
    // the date under it.
    stacked: true,
  },
};

export default norwayClock;
