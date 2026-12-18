/**
 * "The globe has the background right now."
 *
 * Same shape as the typhoon backdrop signal in typhoon.ts, and for the same
 * reason: three modules share `fullscreen_below`, and when one of them wants
 * the whole screen the others have to stand down rather than paint through it.
 * EarthGlobe raises this while it is on screen — one turn every few minutes —
 * and the photo slideshow and the film strip yield until it drops.
 *
 * A module-level flag rather than context: the three are siblings in different
 * regions, and a provider around the whole mirror to carry one boolean would
 * re-render every module each time the globe came and went.
 */

import type { EarthTimetable } from "./earthTimetable";
import { createStore } from "./store";

const active = createStore(false);

export function isEarthBackdropActive(): boolean {
  return active.get();
}

export function setEarthBackdrop(on: boolean): void {
  active.set(on);
}

export function subscribeEarthBackdrop(listener: () => void): () => void {
  return active.subscribe(listener);
}

/**
 * "The globe is all you can see of the background right now."
 *
 * Not the same as the flag above. A visit begins with the globe loading and
 * then fading in over the photos, and ends with its last frame standing while
 * the webcam fades in over it, or fading out to the photos. Through those
 * seconds the globe has the background but does not hide it, and the photo
 * slideshow (BackgroundColor) has to stay drawn underneath: it stands down
 * only while this is up.
 */
const earthCovering = createStore(false);

export function isEarthCovering(): boolean {
  return earthCovering.get();
}

export function setEarthCovering(on: boolean): void {
  earthCovering.set(on);
}

export function subscribeEarthCovering(listener: () => void): () => void {
  return earthCovering.subscribe(listener);
}

/**
 * "The globe is flying out into space" (globe/spaceFlight.ts). The flight
 * has the whole screen for its sky, so the photo strip (PhotoCarousel) steps
 * out of its way for as long as this is up, as it does for the webcam.
 */
const spaceFlight = createStore(false);

export function isSpaceFlightActive(): boolean {
  return spaceFlight.get();
}

export function setSpaceFlightActive(on: boolean): void {
  spaceFlight.set(on);
}

export function subscribeSpaceFlight(listener: () => void): () => void {
  return spaceFlight.subscribe(listener);
}

/**
 * When the globe last came or went, and when it will next (epoch ms), from
 * its own timetable. The webcam (LiveCam) reads it to start loading a few
 * seconds before the globe steps aside and to take the first part of each
 * gap. Null until a globe has published one — with no globe on the mirror at
 * all, the webcam just plays.
 */
export interface EarthSchedule {
  /** In a visit (true) or a gap (false) of the timetable. Published with
   *  the two times in one go, so a reader never sees the new times with the
   *  old side — the backdrop flag above only follows a render later. */
  on: boolean;
  lastSwitch: number;
  nextSwitch: number;
  /** The timetable those came from, to work out the switches after that. */
  timetable: EarthTimetable;
}

// A new object is published every time the globe looks; it is a change
// only when the side or one of the two times is.
const schedule = createStore<EarthSchedule | null>(
  null,
  (a, b) =>
    a?.on === b?.on &&
    a?.lastSwitch === b?.lastSwitch &&
    a?.nextSwitch === b?.nextSwitch,
);

export function getEarthSchedule(): EarthSchedule | null {
  return schedule.get();
}

export function setEarthSchedule(value: EarthSchedule | null): void {
  schedule.set(value);
}

export function subscribeEarthSchedule(listener: () => void): () => void {
  return schedule.subscribe(listener);
}

/**
 * "The webcam has the background right now." Raised by LiveCam from the
 * moment its turn opens until its fade-out is over, and while it is up no
 * background clip is decoded beside the stream, which the Pi has no decoder
 * to spare for (BackgroundColor). Dropped if the stream fails, so the photos
 * fill the gap instead. The photos themselves stand down only for the
 * covering flag below.
 */
const liveCam = createStore(false);

export function isLiveCamBackdropActive(): boolean {
  return liveCam.get();
}

export function setLiveCamBackdrop(on: boolean): void {
  liveCam.set(on);
}

export function subscribeLiveCamBackdrop(listener: () => void): () => void {
  return liveCam.subscribe(listener);
}

/**
 * "The webcam is all you can see of the background right now": playing, and
 * its fade-in finished. The globe keeps its last frame up until this rises,
 * so the camera fades in over the Earth rather than over a photo that shows
 * for a second in between (EarthGlobe), and the photo slideshow stands down
 * while it is up instead of dissolving unseen under the video
 * (BackgroundColor). It drops as the camera starts to fade out.
 */
const liveCamCovering = createStore(false);

export function isLiveCamCovering(): boolean {
  return liveCamCovering.get();
}

export function setLiveCamCovering(on: boolean): void {
  liveCamCovering.set(on);
}

export function subscribeLiveCamCovering(listener: () => void): () => void {
  return liveCamCovering.subscribe(listener);
}

/**
 * What the webcam is doing, and enough to say what it will do next: its
 * cameras and which one has the turn. Published by LiveCam each time it
 * looks (once a second, and at every switch), for the "På skjermen" list
 * (ScreenProgram). Null with no webcam on the mirror.
 */
export interface LiveCamPlan {
  /** The cameras' names, in the order they take turns. */
  titles: string[];
  /** How long a camera has the screen each turn, ms. */
  showMs: number;
  /** off: nothing loaded · load: buffering behind the globe · show: its turn. */
  phase: "off" | "load" | "show";
  /** The turn counter: camera `turn % titles.length` is the one loading or
   *  showing — or, while off, the last one that did. */
  turn: number;
  /** False until a first turn has been taken: the first gap keeps the first
   *  camera, every later one moves on to the next. */
  hadGap: boolean;
  /** It rests through the low-activity windows. */
  restsWhenQuiet: boolean;
}

// Published once a second; a change only when something in it is.
const liveCamPlan = createStore<LiveCamPlan | null>(
  null,
  (a, b) =>
    a?.phase === b?.phase &&
    a?.turn === b?.turn &&
    a?.hadGap === b?.hadGap &&
    a?.showMs === b?.showMs &&
    a?.restsWhenQuiet === b?.restsWhenQuiet &&
    a?.titles.join("\n") === b?.titles.join("\n"),
);

export function getLiveCamPlan(): LiveCamPlan | null {
  return liveCamPlan.get();
}

export function setLiveCamPlan(value: LiveCamPlan | null): void {
  liveCamPlan.set(value);
}

export function subscribeLiveCamPlan(listener: () => void): () => void {
  return liveCamPlan.subscribe(listener);
}

/**
 * "The photos are on screen" (Photos, on its timer): up for the whole of
 * their turn, from before their fade-in until they start to fade out. The
 * Christmas greeting steps aside for them (Christmas).
 */
const photosShowing = createStore(false);

export function isPhotosShowing(): boolean {
  return photosShowing.get();
}

export function setPhotosShowing(on: boolean): void {
  photosShowing.set(on);
}

export function subscribePhotosShowing(listener: () => void): () => void {
  return photosShowing.subscribe(listener);
}

/**
 * "The photos are all you can see": faded in, and not yet fading out. The
 * fire pauses under them as it does under the webcam (Fireplace), so the
 * Pi 3 is not decoding it unseen.
 */
const photosCovering = createStore(false);

export function isPhotosCovering(): boolean {
  return photosCovering.get();
}

export function setPhotosCovering(on: boolean): void {
  photosCovering.set(on);
}

export function subscribePhotosCovering(listener: () => void): () => void {
  return photosCovering.subscribe(listener);
}
