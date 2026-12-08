import { beforeEach, expect, it, jest as mockJestApi } from "@jest/globals";
import { act, renderHook } from "@testing-library/react-native";
import {
  createAudioPlayer,
  createAudioPlaylist,
  setAudioModeAsync,
} from "expo-audio";
import type {
  AudioPlayer,
  AudioPlaylist,
  AudioPlaylistStatus,
} from "expo-audio";
import { Alert } from "react-native";
import { loadQuranArtwork } from "@/lib/quran/audio-artwork";
import { QuranAudioProvider, useQuranAudio } from "./QuranAudioProvider";

// @ts-ignore Jest hoists this global call before the imports.
jest.mock("expo-audio", () => ({
  createAudioPlayer: mockJestApi.fn(),
  createAudioPlaylist: mockJestApi.fn(),
  setAudioModeAsync: mockJestApi.fn(),
}));
// @ts-ignore Jest hoists this global call before the imports.
jest.mock("@/i18n", () => ({
  __esModule: true,
  default: { t: (key: string) => key },
}));
// @ts-ignore Jest hoists this global call before the imports.
jest.mock("@/lib/quran/audio-artwork", () => ({
  loadQuranArtwork: mockJestApi.fn(),
}));

type TestStatus = AudioPlaylistStatus & {
  error?: string | { message: string };
  currentItemId?: string;
};

function makePlayback() {
  let listener: ((status: TestStatus) => void) | undefined;
  let currentIndex = 0;
  const remove = mockJestApi.fn();
  return {
    resetIndex: () => {
      currentIndex = 0;
    },
    get currentIndex() {
      return currentIndex;
    },
    get currentStatus() {
      return {
        id: "test",
        currentIndex,
        currentItemId: "item-" + currentIndex,
        trackCount: 2,
        currentTime: 0,
        duration: 12,
        playing: false,
        isLoaded: false,
        isBuffering: true,
        playbackRate: 1,
        muted: false,
        volume: 1,
        loop: "none",
        didJustFinish: false,
      } as TestStatus;
    },
    skipTo: mockJestApi.fn((index: number) => {
      currentIndex = index;
    }),
    duration: 12,
    next: mockJestApi.fn(),
    previous: mockJestApi.fn(),
    seekTo: mockJestApi
      .fn<(seconds: number) => Promise<void>>()
      .mockResolvedValue(undefined),
    seekToIfCurrent: mockJestApi
      .fn<(seconds: number, itemId: string) => Promise<boolean>>()
      .mockResolvedValue(true),
    play: mockJestApi.fn(),
    pause: mockJestApi.fn(),
    release: mockJestApi.fn(),
    clearLockScreenControls: mockJestApi.fn(),
    setActiveForLockScreen: mockJestApi.fn(),
    remove,
    addListener: mockJestApi.fn((_event: string, callback: typeof listener) => {
      listener = callback;
      return { remove };
    }),
    emit: (overrides: Partial<TestStatus> = {}) => {
      currentIndex = overrides.currentIndex ?? currentIndex;
      listener?.({
        id: "test",
        currentItemId: "item-" + currentIndex,
        currentIndex,
        trackCount: 2,
        currentTime: 3,
        duration: 12,
        playing: true,
        isBuffering: false,
        isLoaded: true,
        playbackRate: 1,
        muted: false,
        volume: 1,
        loop: "none",
        didJustFinish: false,
        ...overrides,
      });
    },
  };
}

let playback: ReturnType<typeof makePlayback>;
const mode = mockJestApi.mocked(setAudioModeAsync);
const playerFactory = mockJestApi.mocked(createAudioPlayer);
const playlistFactory = mockJestApi.mocked(createAudioPlaylist);

beforeEach(() => {
  mockJestApi.restoreAllMocks();
  mockJestApi.resetAllMocks();
  playback = makePlayback();
  mode.mockResolvedValue(undefined);
  mockJestApi
    .mocked(loadQuranArtwork)
    .mockResolvedValue("file:///qalb-icon.png");
  playerFactory.mockImplementation(() => {
    playback.resetIndex();
    return playback as unknown as AudioPlayer;
  });
  playlistFactory.mockImplementation(() => {
    playback.resetIndex();
    return playback as unknown as AudioPlaylist;
  });
});

it("waits for the background audio session before starting and registers single-verse system controls", async () => {
  let configure!: () => void;
  mode.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      configure = resolve;
    }),
  );
  const { result } = renderHook(useQuranAudio, { wrapper: QuranAudioProvider });
  let pending!: Promise<void>;
  act(() => {
    pending = result.current.play("verse.mp3", "Quran 1:1");
  });
  expect(playerFactory).not.toHaveBeenCalled();
  await act(async () => {
    configure();
    await pending;
  });
  expect(mode).toHaveBeenCalledWith({
    playsInSilentMode: true,
    shouldPlayInBackground: true,
    interruptionMode: "doNotMix",
  });
  expect(playback.setActiveForLockScreen).toHaveBeenCalledWith(
    true,
    {
      title: "Quran 1:1",
      albumTitle: "Qalb",
      artworkUrl: "file:///qalb-icon.png",
    },
    {
      showNextTrack: false,
      showPreviousTrack: false,
      showSeekForward: true,
      showSeekBackward: true,
    },
  );
  expect(playback.play).toHaveBeenCalledTimes(1);
});

it("hands the entire surah to a native queue with previous/next controls and tracks native progress", async () => {
  const { result } = renderHook(useQuranAudio, { wrapper: QuranAudioProvider });
  await act(() =>
    result.current.playQueue(["one.mp3", "two.mp3"], "Al-Fatihah"),
  );
  expect(playlistFactory).toHaveBeenCalledWith({
    sources: ["one.mp3", "two.mp3"],
    loop: "none",
  });
  expect(playerFactory).not.toHaveBeenCalled();
  expect(playback.setActiveForLockScreen).toHaveBeenCalledWith(
    true,
    {
      title: "Al-Fatihah",
      albumTitle: "Qalb",
      artworkUrl: "file:///qalb-icon.png",
    },
    {
      showNextTrack: true,
      showPreviousTrack: true,
      showSeekForward: false,
      showSeekBackward: false,
    },
  );
  act(() => playback.emit({ currentIndex: 1, currentTime: 5 }));
  expect(result.current.activeUrl).toBe("two.mp3");
  expect(result.current.status?.currentTime).toBe(5);
  expect(playback.play).toHaveBeenCalledTimes(1);
});

it("preserves controls while paused and resumes the same native queue without losing status updates", async () => {
  const { result } = renderHook(useQuranAudio, { wrapper: QuranAudioProvider });
  await act(() => result.current.playQueue(["one.mp3", "two.mp3"]));
  await act(() => result.current.pause());
  expect(playback.pause).toHaveBeenCalledTimes(1);
  expect(playback.clearLockScreenControls).not.toHaveBeenCalled();
  act(() => playback.emit({ playing: false }));
  expect(result.current.status?.playing).toBe(false);
  await act(() => result.current.playQueue(["one.mp3", "two.mp3"]));
  expect(playlistFactory).toHaveBeenCalledTimes(1);
  act(() => playback.emit({ playing: true, currentIndex: 1 }));
  expect(result.current.status?.playing).toBe(true);
  expect(result.current.activeUrl).toBe("two.mp3");
});

it("clears controls on completion and starts a fresh queue when replayed", async () => {
  const { result } = renderHook(useQuranAudio, { wrapper: QuranAudioProvider });
  await act(() => result.current.playQueue(["one.mp3", "two.mp3"]));
  act(() =>
    playback.emit({ currentIndex: 1, didJustFinish: true, playing: false }),
  );
  expect(result.current.queueActive).toBe(false);
  expect(result.current.activeUrl).toBeNull();
  expect(playback.clearLockScreenControls).toHaveBeenCalledTimes(1);
  act(() => playback.emit({ currentIndex: 1, playing: false }));
  expect(result.current.activeUrl).toBeNull();
  await act(() => result.current.playQueue(["one.mp3", "two.mp3"]));
  expect(playlistFactory).toHaveBeenCalledTimes(2);
  expect(result.current.activeUrl).toBe("one.mp3");
});

it("stops and releases replaced players and ignores their late events", async () => {
  const { result, unmount } = renderHook(useQuranAudio, {
    wrapper: QuranAudioProvider,
  });
  await act(() => result.current.play("old.mp3"));
  const old = playback;
  playback = makePlayback();
  await act(() => result.current.playQueue(["new.mp3"]));
  expect(old.remove).toHaveBeenCalledTimes(1);
  expect(old.pause).toHaveBeenCalledTimes(1);
  expect(old.clearLockScreenControls).toHaveBeenCalledTimes(1);
  expect(old.release).toHaveBeenCalledTimes(1);
  act(() => old.emit({ didJustFinish: true }));
  expect(result.current.activeUrl).toBe("new.mp3");
  unmount();
  expect(playback.release).toHaveBeenCalledTimes(1);
});

it("cancels pending playback when paused or unmounted", async () => {
  let configure!: () => void;
  mode.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      configure = resolve;
    }),
  );
  const { result, unmount } = renderHook(useQuranAudio, {
    wrapper: QuranAudioProvider,
  });
  let pending!: Promise<void>;
  act(() => {
    pending = result.current.play("verse.mp3");
  });
  await act(() => result.current.pause());
  await act(async () => {
    configure();
    await pending;
  });
  expect(playerFactory).not.toHaveBeenCalled();
  mode.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      configure = resolve;
    }),
  );
  act(() => {
    pending = result.current.playQueue(["one.mp3"]);
  });
  unmount();
  await act(async () => {
    configure();
    await pending;
  });
  expect(playlistFactory).not.toHaveBeenCalled();
});

it("cleans up native playback errors and lets the user retry", async () => {
  const alert = mockJestApi.spyOn(Alert, "alert").mockImplementation(() => {});
  const { result } = renderHook(useQuranAudio, { wrapper: QuranAudioProvider });
  await act(() => result.current.play("verse.mp3"));
  act(() => playback.emit({ error: "Cannot load audio" }));
  expect(result.current.activeUrl).toBeNull();
  expect(playback.release).toHaveBeenCalledTimes(1);
  expect(alert).toHaveBeenCalledTimes(1);
  await act(() => result.current.play("verse.mp3"));
  expect(playerFactory).toHaveBeenCalledTimes(2);
});

it("routes in-app previous/next and resume to the current native queue", async () => {
  const { result } = renderHook(useQuranAudio, { wrapper: QuranAudioProvider });
  await act(() =>
    result.current.playQueue(["one.mp3", "two.mp3"], "Al-Fatihah"),
  );
  expect(result.current.title).toBe("Al-Fatihah");
  expect(result.current.trackCount).toBe(2);
  act(() => {
    result.current.previous();
    result.current.next();
  });
  expect(playback.previous).not.toHaveBeenCalled();
  expect(playback.next).toHaveBeenCalledTimes(1);
  act(() => playback.emit({ currentIndex: 1 }));
  act(() => {
    result.current.previous();
    result.current.next();
  });
  expect(playback.previous).toHaveBeenCalledTimes(1);
  expect(playback.next).toHaveBeenCalledTimes(1);
  await act(() => result.current.pause());
  expect(result.current.isPlaying).toBe(false);
  await act(() => result.current.resume());
  expect(result.current.isPlaying).toBe(true);
  expect(playlistFactory).toHaveBeenCalledTimes(1);
});

it("clamps seeks and ignores a scrub released after the native queue advances", async () => {
  const { result } = renderHook(useQuranAudio, { wrapper: QuranAudioProvider });
  await act(() => result.current.playQueue(["one.mp3", "two.mp3"]));
  await act(() => result.current.seek(99, "item-0"));
  expect(playback.seekToIfCurrent).toHaveBeenLastCalledWith(12, "item-0");
  await act(() => result.current.seek(-5, "item-0"));
  expect(playback.seekToIfCurrent).toHaveBeenLastCalledWith(0, "item-0");
  act(() => playback.emit({ currentIndex: 1 }));
  await act(() => result.current.seek(5, "item-0"));
  await act(() => result.current.seek(NaN, "item-1"));
  expect(playback.seekToIfCurrent).toHaveBeenCalledTimes(2);
  expect(playback.seekTo).not.toHaveBeenCalled();
});

it("stops playback and clears metadata when the in-app player is closed", async () => {
  const { result } = renderHook(useQuranAudio, { wrapper: QuranAudioProvider });
  await act(() => result.current.playQueue(["one.mp3"], "Al-Fatihah"));
  act(() => result.current.stop());
  expect(playback.release).toHaveBeenCalledTimes(1);
  expect(playback.clearLockScreenControls).toHaveBeenCalledTimes(1);
  expect(result.current.activeUrl).toBeNull();
  expect(result.current.title).toBeNull();
  expect(result.current.trackCount).toBe(0);
  expect(result.current.isPlaying).toBe(false);
  await act(() => result.current.resume());
  expect(playlistFactory).toHaveBeenCalledTimes(1);
});

it("starts individual ayahs at their index in the full native queue", async () => {
  const { result } = renderHook(useQuranAudio, { wrapper: QuranAudioProvider });
  await act(() =>
    result.current.playQueue(
      ["one.mp3", "two.mp3", "three.mp3"],
      "Al-Fatihah",
      1,
    ),
  );
  expect(playback.skipTo).toHaveBeenCalledWith(1);
  expect(result.current.activeUrl).toBe("two.mp3");
  expect(result.current.trackCount).toBe(3);
  act(() => {
    result.current.previous();
    result.current.next();
  });
  expect(playback.previous).toHaveBeenCalledTimes(1);
  expect(playback.next).toHaveBeenCalledTimes(1);
  await act(() =>
    result.current.playQueue(
      ["one.mp3", "two.mp3", "three.mp3"],
      "Al-Fatihah",
      2,
    ),
  );
  expect(playlistFactory).toHaveBeenCalledTimes(1);
  expect(playback.skipTo).toHaveBeenLastCalledWith(2);
  expect(result.current.activeUrl).toBe("three.mp3");
});

it("does not create playback for an invalid starting ayah", async () => {
  const { result } = renderHook(useQuranAudio, { wrapper: QuranAudioProvider });
  await expect(
    result.current.playQueue(["one.mp3"], "Al-Fatihah", -1),
  ).rejects.toThrow("Invalid");
  expect(playlistFactory).not.toHaveBeenCalled();
});

it("ignores an older ayah load after a newer playback intent starts", async () => {
  const { result } = renderHook(useQuranAudio, { wrapper: QuranAudioProvider });
  const older = result.current.requestPlayback();
  const newer = result.current.requestPlayback();
  await act(() =>
    newer.playQueue(["one.mp3", "two.mp3", "three.mp3"], "Surah", 2),
  );
  expect(older.isCurrent()).toBe(false);
  await act(() => older.playQueue(["old.mp3"], "Old", 0));
  expect(playlistFactory).toHaveBeenCalledTimes(1);
  expect(result.current.activeUrl).toBe("three.mp3");
  expect(playback.skipTo).toHaveBeenCalledWith(2);
});

it.each(["pause", "stop"] as const)(
  "cancels a loading ayah when the user chooses %s",
  async (action) => {
    const { result } = renderHook(useQuranAudio, {
      wrapper: QuranAudioProvider,
    });
    const intent = result.current.requestPlayback();
    await act(async () => {
      await result.current[action]();
    });
    await act(() => intent.playQueue(["late.mp3"], "Late", 0));
    expect(playlistFactory).not.toHaveBeenCalled();
    expect(result.current.isPlaying).toBe(false);
  },
);

it("passes item identity to the native guard when the queue advances during bridge delivery", async () => {
  const { result } = renderHook(useQuranAudio, { wrapper: QuranAudioProvider });
  await act(() => result.current.playQueue(["one.mp3", "two.mp3"]));
  let execute!: () => void;
  const applied: number[] = [];
  playback.seekToIfCurrent.mockImplementation(
    (seconds, itemId) =>
      new Promise((resolve) => {
        execute = () => {
          const current = playback.currentStatus as AudioPlaylistStatus & {
            currentItemId: string;
          };
          if (current.currentItemId !== itemId) {
            resolve(false);
            return;
          }
          applied.push(seconds);
          resolve(true);
        };
      }),
  );
  let pending!: Promise<void>;
  act(() => {
    pending = result.current.seek(8, "item-0");
  });
  act(() => playback.emit({ currentIndex: 1 }));
  await act(async () => {
    execute();
    await pending;
  });
  expect(applied).toEqual([]);
  expect(playback.seekTo).not.toHaveBeenCalled();
});

it("never falls back to an unguarded seek in an older native host", async () => {
  const { result } = renderHook(useQuranAudio, { wrapper: QuranAudioProvider });
  await act(() => result.current.playQueue(["one.mp3"]));
  delete (playback as Partial<typeof playback>).seekToIfCurrent;
  await act(() => result.current.seek(5, "item-0"));
  expect(playback.seekTo).not.toHaveBeenCalled();
});

it("cleans up an asynchronous iOS playlist failure and recreates the queue on retry", async () => {
  const alert = mockJestApi.spyOn(Alert, "alert").mockImplementation(() => {});
  const { result } = renderHook(useQuranAudio, { wrapper: QuranAudioProvider });
  await act(() => result.current.playQueue(["one.mp3", "two.mp3"]));
  act(() =>
    playback.emit({
      playing: false,
      isLoaded: false,
      isBuffering: false,
      error: "Unable to load audio",
    }),
  );
  expect(result.current.isPlaying).toBe(false);
  expect(result.current.activeUrl).toBeNull();
  expect(result.current.status).toBeNull();
  expect(playback.release).toHaveBeenCalledTimes(1);
  expect(alert).toHaveBeenCalledTimes(1);
  await act(() => result.current.playQueue(["one.mp3", "two.mp3"]));
  expect(playlistFactory).toHaveBeenCalledTimes(2);
});
