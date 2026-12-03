// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { createYouTubePlayer } from './youtube';

afterEach(() => { delete (window as { YT?: unknown }).YT; });

function stubApi() {
  const yt = {
    videoId: '', loadVideoById: vi.fn(), playVideo: vi.fn(), pauseVideo: vi.fn(),
    getCurrentTime: () => 12, getVideoData: () => ({ video_id: yt.videoId }),
  };
  let events!: Record<string, (e: { data: number }) => void>;
  (window as { YT?: unknown }).YT = {
    Player: function (_el: unknown, opts: { events: typeof events; playerVars: Record<string, unknown> }) {
      events = opts.events;
      expect(opts.playerVars.controls).toBe(1);
      queueMicrotask(() => events.onReady({ data: 0 }));
      return yt;
    },
  };
  return { yt, send: (name: string, data: number) => events[name]({ data }) };
}

test('reports each end or error once, and never for the previous video', async () => {
  const { yt, send } = stubApi();
  const player = await createYouTubePlayer(document.createElement('div'));
  const ended = vi.fn();
  const error = vi.fn();
  player.on('ended', ended);
  player.on('error', error);

  player.load('aaaaaaaaaaa', 30);
  expect(yt.loadVideoById).toHaveBeenCalledWith({ videoId: 'aaaaaaaaaaa', startSeconds: 30 });
  yt.videoId = 'aaaaaaaaaaa';
  send('onStateChange', 0);
  send('onStateChange', 0);
  expect(ended).toHaveBeenCalledTimes(1);

  player.load('bbbbbbbbbbb', 0);
  send('onStateChange', 0); // late event while the player still holds video a
  expect(ended).toHaveBeenCalledTimes(1);

  send('onError', 150);
  send('onError', 150);
  expect(error).toHaveBeenCalledTimes(1);
  expect(error).toHaveBeenCalledWith(150);
});

test('a pause asked for while loading sticks once playback begins', async () => {
  const { yt, send } = stubApi();
  const player = await createYouTubePlayer(document.createElement('div'));
  player.load('aaaaaaaaaaa', 30);
  player.pause();
  yt.pauseVideo.mockClear();
  send('onStateChange', 1);
  expect(yt.pauseVideo).toHaveBeenCalledTimes(1);
  send('onStateChange', 1); // the host pressing play afterwards is respected
  expect(yt.pauseVideo).toHaveBeenCalledTimes(1);
});
