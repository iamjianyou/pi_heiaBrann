/**
 * A small shared value outside React: one module sets it, others read it and
 * hear when it changes.
 *
 * The mirror's modules sit in different regions with nothing but the whole
 * app above them, so a flag one of them raises — the globe is up, the webcam
 * has the screen, a storm is near — lives in one of these rather than in a
 * context, which would re-render every module each time it changed.
 * Listeners hear only real changes: setting the value it already has does
 * nothing.
 */
export interface Store<T> {
  get(): T;
  set(value: T): void;
  /** Adds a listener; returns the function that removes it. */
  subscribe(listener: () => void): () => void;
}

/** One value. `same` decides what counts as a change (default `===`). */
export function createStore<T>(
  initial: T,
  same: (a: T, b: T) => boolean = (a, b) => a === b,
): Store<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next) {
      if (same(value, next)) return;
      value = next;
      listeners.forEach((fn) => fn());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** One value per key — per place, say — each with its own listeners; a key
 *  never set reads as `fallback`. */
export interface KeyedStore<T> {
  get(key: string): T;
  set(key: string, value: T): void;
  subscribe(key: string, listener: () => void): () => void;
}

export function createKeyedStore<T>(fallback: T): KeyedStore<T> {
  const values = new Map<string, T>();
  const listeners = new Map<string, Set<() => void>>();
  return {
    get: (key) => values.get(key) ?? fallback,
    set(key, value) {
      if ((values.get(key) ?? fallback) === value) return;
      values.set(key, value);
      listeners.get(key)?.forEach((fn) => fn());
    },
    subscribe(key, listener) {
      const set = listeners.get(key) ?? new Set<() => void>();
      set.add(listener);
      listeners.set(key, set);
      return () => {
        set.delete(listener);
        if (set.size === 0) listeners.delete(key);
      };
    },
  };
}
