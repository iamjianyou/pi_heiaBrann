import { createStore } from "./store";

/**
 * How far up from the bottom edge the photo strip (PhotoCarousel) reaches,
 * in CSS px; 0 while it is not on screen. The globe's distance ruler
 * (modules/globe/distanceRuler.tsx) stands just above it, and goes back
 * down to the foot of the screen when the strip steps aside for the flight
 * or the webcam.
 */
const stripTop = createStore(0);

export function getPhotoStripTop(): number {
  return stripTop.get();
}

export function setPhotoStripTop(px: number): void {
  stripTop.set(px);
}

export function subscribePhotoStripTop(listener: () => void): () => void {
  return stripTop.subscribe(listener);
}
