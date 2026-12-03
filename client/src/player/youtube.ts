import { createEmitter } from './emitter';
import type { Player } from './types';

interface YTPlayer {
  loadVideoById(opts: { videoId: string; startSeconds: number }): void;
  playVideo(): void;
  pauseVideo(): void;
  getCurrentTime(): number;
  getVideoData?(): { video_id?: string };
}

interface YTNamespace {
  Player: new (el: HTMLElement, opts: {
    width: string;
    height: string;
    playerVars: Record<string, string | number>;
    events: {
      onReady: () => void;
      onStateChange: (e: { data: number }) => void;
      onError: (e: { data: number }) => void;
    };
  }) => YTPlayer;
}

declare global {
  interface Window { YT?: YTNamespace; onYouTubeIframeAPIReady?: () => void }
}

const ENDED = 0;
const PLAYING = 1;
const PAUSED = 2;

let api: Promise<YTNamespace> | undefined;

function loadApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  api ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    window.onYouTubeIframeAPIReady = () => resolve(window.YT!);
    script.src = 'https://www.youtube.com/iframe_api';
    script.onerror = () => {
      script.remove();
      api = undefined; // allow a retry
      reject(new Error('Could not load the YouTube player'));
    };
    document.head.appendChild(script);
  });
  return api;
}

export async function createYouTubePlayer(el: HTMLElement): Promise<Player> {
  const YT = await loadApi();
  // YouTube replaces the node it is given with an iframe, so hand it one React does not own.
  const mount = document.createElement('div');
  el.replaceChildren(mount);

  const { on, emit } = createEmitter();
  let current = '';
  let finished = false; // an end or error was already reported for the current load
  let starting = false; // loaded, but playback has not begun yet
  let pauseOnStart = false;

  return new Promise((resolve) => {
    const yt: YTPlayer = new YT.Player(mount, {
      width: '100%',
      height: '100%',
      playerVars: { controls: 1, autoplay: 1, playsinline: 1, rel: 0, origin: window.location.origin },
      events: {
        onReady: () => resolve({
          on,
          load(videoId, startSec) {
            current = videoId;
            finished = false;
            starting = true;
            pauseOnStart = false;
            yt.loadVideoById({ videoId, startSeconds: startSec });
          },
          play() {
            pauseOnStart = false;
            yt.playVideo();
          },
          pause() {
            if (starting) pauseOnStart = true;
            yt.pauseVideo();
          },
          getPositionSec: () => yt.getCurrentTime() || 0,
        }),
        onStateChange: ({ data }) => {
          if (data === PLAYING) {
            starting = false;
            if (pauseOnStart) {
              pauseOnStart = false;
              yt.pauseVideo();
              return;
            }
            emit('playing');
          } else if (data === PAUSED) {
            emit('paused');
          } else if (data === ENDED && !finished) {
            const id = yt.getVideoData?.().video_id;
            if (id && id !== current) return; // late event from the previous video
            finished = true;
            emit('ended');
          }
        },
        onError: ({ data }) => {
          if (finished) return;
          finished = true;
          emit('error', data);
        },
      },
    });
  });
}
