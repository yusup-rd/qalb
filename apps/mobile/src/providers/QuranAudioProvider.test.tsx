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
};

function makePlayback() {
  let listener: ((status: TestStatus) => void) | undefined;
  let currentIndex = 0;
  const remove = mockJestApi.fn();
  return {
    get currentIndex() {
      return currentIndex;
    },
    get currentStatus() {
      return {
        currentIndex,
        playing: false,
        isLoaded: false,
        isBuffering: true,
      } as AudioPlaylistStatus;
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
  playerFactory.mockImplementation(() => playback as unknown as AudioPlayer);
  playlistFactory.mockImplementation(
    () => playback as unknown as AudioPlaylist,
  );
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
  await act(() => result.current.seek(99, "one.mp3"));
  expect(playback.seekTo).toHaveBeenLastCalledWith(12);
  await act(() => result.current.seek(-5, "one.mp3"));
  expect(playback.seekTo).toHaveBeenLastCalledWith(0);
  act(() => playback.emit({ currentIndex: 1 }));
  await act(() => result.current.seek(5, "one.mp3"));
  await act(() => result.current.seek(NaN, "two.mp3"));
  expect(playback.seekTo).toHaveBeenCalledTimes(2);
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
