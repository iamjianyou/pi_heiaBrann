/**
 * YouTube's IFrame Player API: the little of it the mirror uses, and the
 * script that brings it, fetched the first time a player is wanted.
 * The same loader as ../pi_nordboveien's FootballTrick.
 */

export type YouTubePlayer = {
  playVideo(): void;
  pauseVideo(): void;
  mute(): void;
  unMute(): void;
  setVolume(volume: number): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  setOption(module: string, option: string, value: unknown): void;
  unloadModule(module: string): void;
  destroy(): void;
};

export type YouTubeApi = {
  Player: new (
    element: HTMLElement,
    options: {
      width: string;
      height: string;
      videoId: string;
      host: string;
      playerVars: Record<string, number | string>;
      events: {
        onReady?: () => void;
        onStateChange?: (event: { data: number }) => void;
        onApiChange?: () => void;
        onError?: () => void;
      };
    },
  ) => YouTubePlayer;
};

/** The player's states (onStateChange): the video has run to its end, or is
 *  running. */
export const ENDED = 0;
export const PLAYING = 1;

let youTube: Promise<YouTubeApi> | undefined;

export function youTubeApi(): Promise<YouTubeApi> {
  youTube ??= new Promise<YouTubeApi>((resolve, reject) => {
    const w = window as unknown as {
      YT?: YouTubeApi;
      onYouTubeIframeAPIReady?: () => void;
    };
    if (w.YT?.Player) return resolve(w.YT);
    w.onYouTubeIframeAPIReady = () => resolve(w.YT as YouTubeApi);
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = () => {
      // Forgotten, so the next try asks again: the network may be back.
      youTube = undefined;
      script.remove();
      reject(new Error("YouTube's player did not load"));
    };
    document.head.append(script);
  });
  return youTube;
}
