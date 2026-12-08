import { beforeEach, expect, it, jest as mockJestApi } from "@jest/globals";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { createAudioPlaylist, setAudioModeAsync } from "expo-audio";
import type { AudioPlaylist } from "expo-audio";
import { Alert } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import { AudioButton } from "@/components/quran/AudioButton";
import type { AyahAudio } from "@/types/quran";
import { QuranAudioProvider, useQuranAudio } from "./QuranAudioProvider";

// @ts-ignore Jest hoists this global call before the imports.
jest.mock("expo-audio", () => ({
  createAudioPlaylist: mockJestApi.fn(),
  setAudioModeAsync: mockJestApi.fn(),
}));
// @ts-ignore Jest hoists this global call before the imports.
jest.mock("@/lib/quran/audio-artwork", () => ({
  loadQuranArtwork: async () => undefined,
}));
// @ts-ignore Jest hoists this global call before the imports.
jest.mock("@/i18n", () => ({
  __esModule: true,
  default: { t: (key: string) => key },
}));
// @ts-ignore Jest hoists this global call before the imports.
jest.mock("@/lib/quran/chapter-cache", () => ({
  loadQuranChapter: async () => ({
    chapter: { nameSimple: "Al-Fatihah" },
    verses: [{ audio: { url: "one.mp3" } }, { audio: { url: "two.mp3" } }],
  }),
}));
// @ts-ignore Jest hoists this global call before the imports.
jest.mock("@/providers/ThemeProvider", () => ({
  useTheme: () => ({ colors: { primary: "#134e43" } }),
}));
// @ts-ignore Jest hoists this global call before the imports.
jest.mock("expo-sqlite", () => ({ useSQLiteContext: () => ({}) }));
// @ts-ignore Jest hoists this global call before the imports.
jest.mock("@expo/vector-icons", () => ({ FontAwesome6: () => null }));
// @ts-ignore Jest hoists this global call before the imports.
jest.mock("@react-native-community/netinfo", () => ({
  __esModule: true,
  default: { fetch: mockJestApi.fn() },
}));
// @ts-ignore Jest hoists this global call before the imports.
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
// @ts-ignore Jest hoists this global call before the imports.
jest.mock("@/components/ui/animated/SmoothPressable", () => ({
  SmoothPressable:
    mockJestApi.requireActual<typeof import("react-native")>("react-native")
      .Pressable,
}));

beforeEach(() => {
  mockJestApi.restoreAllMocks();
  mockJestApi.clearAllMocks();
  mockJestApi.mocked(setAudioModeAsync).mockResolvedValue(undefined);
  mockJestApi
    .mocked(NetInfo.fetch)
    .mockResolvedValue({ isConnected: true } as Awaited<
      ReturnType<typeof NetInfo.fetch>
    >);
});

it("leaves loading state when an ayah fails after connectivity succeeds, then recreates playback on retry", async () => {
  const alert = mockJestApi.spyOn(Alert, "alert").mockImplementation(() => {});
  const status = {
    currentIndex: 1,
    currentItemId: "item-1",
    playing: false,
    isLoaded: false,
    isBuffering: true,
    error: undefined as string | undefined,
  };
  let emit!: (value: typeof status) => void;
  const native = {
    currentStatus: status,
    skipTo: mockJestApi.fn(),
    play: mockJestApi.fn(),
    pause: mockJestApi.fn(),
    release: mockJestApi.fn(),
    clearLockScreenControls: mockJestApi.fn(),
    setActiveForLockScreen: mockJestApi.fn(),
    addListener: (_name: string, callback: typeof emit) => {
      emit = callback;
      return { remove: mockJestApi.fn() };
    },
  };
  mockJestApi
    .mocked(createAudioPlaylist)
    .mockReturnValue(native as unknown as AudioPlaylist);
  let controls!: ReturnType<typeof useQuranAudio>;
  function Content() {
    controls = useQuranAudio();
    return (
      <AudioButton audio={{ url: "two.mp3" } as AyahAudio} chapterId={1} />
    );
  }
  const screen = render(
    <QuranAudioProvider>
      <Content />
    </QuranAudioProvider>,
  );
  fireEvent.press(screen.getByLabelText("audioPlay"));
  await waitFor(() => expect(native.play).toHaveBeenCalledTimes(1));
  expect(NetInfo.fetch).toHaveBeenCalledTimes(1);
  expect(native.skipTo).toHaveBeenCalledWith(1);
  expect(controls.isPlaying).toBe(true);
  act(() => emit({ ...status, isBuffering: false, error: "Download failed" }));
  expect(controls.isPlaying).toBe(false);
  expect(controls.activeUrl).toBeNull();
  expect(controls.status).toBeNull();
  expect(native.release).toHaveBeenCalledTimes(1);
  expect(alert).toHaveBeenCalledWith("quran.audioTitle", "quran.audioError");
  fireEvent.press(screen.getByLabelText("audioPlay"));
  await waitFor(() => expect(createAudioPlaylist).toHaveBeenCalledTimes(2));
  expect(controls.isPlaying).toBe(true);
});
