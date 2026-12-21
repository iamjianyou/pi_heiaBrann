// Every config shape in one import ("../types"), kept by part under ./types:
//   app.ts         the layout, the module list, the schedules and settings
//   modules.ts     the clock's, the weather's, the rain strip's, the Pi box's, the webcam's and the fire's
//   football.ts    the football panel's
//   earthGlobe.ts  the globe's
export type * from "./types/app";
export type * from "./types/modules";
export type * from "./types/football";
export type * from "./types/earthGlobe";
