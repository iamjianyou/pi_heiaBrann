import type { ModuleDefinition } from "../../types";

// ===== Raspberry Pi health (CPU temp/usage, memory, uptime) =====
const systemInfo: ModuleDefinition = {
  module: "systeminfo",
  position: "bottom_left",
  config: {
    title: "Raspberry Pi",
    // showHost: false,   // hide the hostname/load footer
    // warnTempC: 65, hotTempC: 75,  // temp colour thresholds
  },
};

export default systemInfo;
