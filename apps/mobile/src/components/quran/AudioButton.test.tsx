import { beforeEach, expect, it, jest as mockJestApi } from "@jest/globals";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { useQuranAudio } from "@/providers/QuranAudioProvider";
import { loadQuranChapter } from "@/lib/quran/chapter-cache";
import { AudioButton } from "./AudioButton";
import type { AyahAudio } from "@/types/quran";

// @ts-ignore Jest hoists this global call before the imports.
jest.mock("@/providers/QuranAudioProvider", () => ({
  useQuranAudio: mockJestApi.fn(),
}));
// @ts-ignore Jest hoists this global call before the imports.
jest.mock("@/lib/quran/chapter-cache", () => ({
  loadQuranChapter: mockJestApi.fn(),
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
  default: { fetch: async () => ({ isConnected: true }) },
}));
// @ts-ignore Jest hoists this global call before the imports.
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
// @ts-ignore Jest hoists this global call before the imports.
jest.mock("../ui/animated/SmoothPressable", () => ({
  SmoothPressable:
    mockJestApi.requireActual<typeof import("react-native")>("react-native")
      .Pressable,
}));

const playQueue = mockJestApi
  .fn<() => Promise<void>>()
  .mockResolvedValue(undefined);
const resume = mockJestApi
  .fn<() => Promise<void>>()
  .mockResolvedValue(undefined);
const pause = mockJestApi
  .fn<() => Promise<void>>()
  .mockResolvedValue(undefined);
const audio = { url: "two.mp3" } as AyahAudio;
const isCurrent = mockJestApi.fn(() => true);
const requestPlayback = mockJestApi.fn(() => ({ isCurrent, playQueue }));

beforeEach(() => {
  mockJestApi.clearAllMocks();
  isCurrent.mockReturnValue(true);
  mockJestApi.mocked(useQuranAudio).mockReturnValue({
    activeUrl: null,
    isPlaying: false,
    requestPlayback,
    playQueue,
    resume,
    pause,
  } as unknown as ReturnType<typeof useQuranAudio>);
  mockJestApi.mocked(loadQuranChapter).mockResolvedValue({
    chapter: { nameSimple: "Al-Fatihah" },
    verses: [
      { audio: { url: "one.mp3" } },
      { audio: { url: "two.mp3" } },
      { audio: null },
      { audio: { url: "three.mp3" } },
    ],
  } as unknown as Awaited<ReturnType<typeof loadQuranChapter>>);
});

it("loads a complete surah queue and starts at the tapped ayah", async () => {
  const screen = render(<AudioButton audio={audio} chapterId={1} />);
  fireEvent.press(screen.getByLabelText("audioPlay"));
  await waitFor(() => expect(playQueue).toHaveBeenCalledTimes(1));
  expect(playQueue.mock.calls[0]).toEqual([
    ["one.mp3", "two.mp3", "three.mp3"],
    "Al-Fatihah",
    1,
  ]);
});
it("resumes the active ayah without rebuilding or resetting the queue", async () => {
  mockJestApi.mocked(useQuranAudio).mockReturnValue({
    activeUrl: "two.mp3",
    isPlaying: false,
    requestPlayback,
    playQueue,
    resume,
    pause,
  } as unknown as ReturnType<typeof useQuranAudio>);
  const screen = render(<AudioButton audio={audio} chapterId={1} />);
  fireEvent.press(screen.getByLabelText("audioPlay"));
  await waitFor(() => expect(resume).toHaveBeenCalledTimes(1));
  expect(loadQuranChapter).not.toHaveBeenCalled();
  expect(playQueue).not.toHaveBeenCalled();
});

it("registers intent before chapter loading and drops a superseded continuation", async () => {
  let finish!: (value: Awaited<ReturnType<typeof loadQuranChapter>>) => void;
  mockJestApi.mocked(loadQuranChapter).mockImplementationOnce(() => {
    expect(requestPlayback).toHaveBeenCalledTimes(1);
    return new Promise((resolve) => {
      finish = resolve;
    });
  });
  const screen = render(<AudioButton audio={audio} chapterId={1} />);
  fireEvent.press(screen.getByLabelText("audioPlay"));
  await waitFor(() => expect(loadQuranChapter).toHaveBeenCalledTimes(1));
  isCurrent.mockReturnValue(false);
  await act(async () => {
    finish({
      chapter: { nameSimple: "Old" },
      verses: [{ audio }],
    } as unknown as Awaited<ReturnType<typeof loadQuranChapter>>);
  });
  expect(playQueue).not.toHaveBeenCalled();
  expect(screen.getByLabelText("audioPlay")).toBeTruthy();
});
