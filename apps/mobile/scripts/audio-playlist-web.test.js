const { afterAll, beforeEach, expect, it, jest } = require("@jest/globals");

// Exercise the patched published web bundle, not a mock of expo-audio.
jest.mock("expo-audio/build/MediaSessionController.web", () => ({
  mediaSessionController: new Proxy({}, { get: () => jest.fn() }),
}));

class SharedPlayback {
  listeners = new Map();
  addListener(name, callback) {
    this.listeners.set(name, callback);
    return { remove: () => this.listeners.delete(name) };
  }
  emit(name, status) {
    this.listeners.get(name)?.(status);
  }
}

class Media {
  static instances = [];
  currentTime = 0;
  duration = 12;
  readyState = 4;
  paused = true;
  ended = false;
  error = null;
  play = jest.fn(async () => {
    this.paused = false;
    this.onplay?.();
  });
  pause() {
    this.paused = true;
    this.onpause?.();
  }
  load() {}
  removeAttribute() {}
  constructor(uri) {
    this.src = uri;
    Media.instances.push(this);
  }
}

const originalAudio = global.Audio;
const originalExpo = global.expo;
global.Audio = Media;
global.expo = { ...originalExpo, SharedObject: SharedPlayback };
const { AudioPlaylistWeb } = require("expo-audio/build/AudioPlaylist.web");
const { PLAYLIST_STATUS_UPDATE } = require("expo-audio/build/AudioEventKeys");

beforeEach(() => {
  Media.instances = [];
});
afterAll(() => {
  global.Audio = originalAudio;
  global.expo = originalExpo;
});

it("reports an asynchronous media load error through playlist status", () => {
  const queue = new AudioPlaylistWeb(["one.mp3", "two.mp3"]);
  const receive = jest.fn();
  queue.addListener(PLAYLIST_STATUS_UPDATE, receive);
  const media = Media.instances[0];
  media.error = { message: "Download failed" };
  media.onerror();
  expect(receive).toHaveBeenLastCalledWith(
    expect.objectContaining({
      error: "Download failed",
      playing: false,
      isBuffering: false,
      isLoaded: false,
    }),
  );
  expect(queue.currentStatus.error).toBe("Download failed");
});

it("rejects a seek for the previous item, even if both URLs are equal", async () => {
  const queue = new AudioPlaylistWeb(["same.mp3", "same.mp3"]);
  const previous = queue.currentStatus.currentItemId;
  queue.next();
  expect(queue.currentStatus.currentItemId).not.toBe(previous);
  expect(await queue.seekToIfCurrent(8, previous)).toBe(false);
  expect(queue.currentTime).toBe(0);
  expect(
    await queue.seekToIfCurrent(8, queue.currentStatus.currentItemId),
  ).toBe(true);
  expect(queue.currentTime).toBe(8);
});

it.each([2, 3, 4])("recognizes a promoted preload at readyState %i without another load event", (readyState) => {
  const queue = new AudioPlaylistWeb(["one.mp3", "two.mp3"]);
  const preloaded = Media.instances[1];
  preloaded.readyState = readyState;
  const receive = jest.fn();
  queue.addListener(PLAYLIST_STATUS_UPDATE, receive);
  queue.next();
  expect(receive).toHaveBeenLastCalledWith(
    expect.objectContaining({ currentIndex: 1, isLoaded: true, isBuffering: false, duration: 12 }),
  );
});

it.each([0, 1])("keeps load callbacks active for a promoted preload at readyState %i", (readyState) => {
  const queue = new AudioPlaylistWeb(["one.mp3", "two.mp3"]);
  const preloaded = Media.instances[1];
  preloaded.readyState = readyState;
  queue.next();
  expect(queue.currentStatus).toEqual(
    expect.objectContaining({ isLoaded: false, isBuffering: true }),
  );
  preloaded.readyState = 2;
  preloaded.onloadedmetadata();
  preloaded.onloadeddata();
  expect(queue.currentStatus).toEqual(
    expect.objectContaining({ isLoaded: true, isBuffering: false, duration: 12 }),
  );
});

it("reports asynchronous play rejections so callers can clean up", async () => {
  const queue = new AudioPlaylistWeb(["one.mp3"]);
  Media.instances[0].play.mockRejectedValueOnce(new Error("Cannot play"));
  queue.play();
  await Promise.resolve();
  expect(queue.currentStatus.error).toBe("Cannot play");
  expect(queue.currentStatus.playing).toBe(false);
});

it("releases current and preloaded media after a failed queue is discarded", () => {
  const queue = new AudioPlaylistWeb(["one.mp3", "two.mp3"]);
  const media = [...Media.instances];
  media[0].error = { message: "Download failed" };
  media[0].onerror();
  queue.release();
  expect(queue.currentStatus.trackCount).toBe(0);
  expect(queue.currentStatus.error).toBeNull();
  for (const item of media) {
    expect(item.onplay).toBeNull();
    expect(item.onerror).toBeNull();
  }
});
