// Every config shape in one import ("../types"), kept by part under ./types:
//   app.ts         the layout, the module list, the schedules and settings
//   modules.ts     the clock's, the weather's and the rain strip's
//   football.ts    the football panel's
export type * from "./types/app";
export type * from "./types/modules";
export type * from "./types/football";
