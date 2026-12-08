import { beforeEach, expect, it, jest as mockJestApi } from "@jest/globals";
import { fireEvent, render } from "@testing-library/react-native";
import { useQuranAudio } from "@/providers/QuranAudioProvider";
import type { AudioPlaylistStatus } from "expo-audio";
import { QuranAudioPlayer } from "./QuranAudioPlayer";

// @ts-ignore Jest hoists this global call before the imports.
jest.mock("@/providers/QuranAudioProvider", () => ({
  useQuranAudio: mockJestApi.fn(),
}));
// @ts-ignore Jest hoists this global call before the imports.
jest.mock("@/providers/ThemeProvider", () => ({
  useTheme: () => ({
    colors: {
      primary: "#134e43",
      primaryForeground: "#fff",
      foreground: "#111",
      border: "#ddd",
    },
  }),
}));
// @ts-ignore Jest hoists this global call before the imports.
jest.mock("@expo/vector-icons", () => ({ FontAwesome6: () => null }));
// @ts-ignore Jest hoists this global call before the imports.
jest.mock("@react-native-community/slider", () => ({
  __esModule: true,
  default:
    mockJestApi.requireActual<typeof import("react-native")>("react-native")
      .View,
}));
// @ts-ignore Jest hoists this global call before the imports.
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const hook = mockJestApi.mocked(useQuranAudio);
function audioState() {
  return {
    activeUrl: "one.mp3",
    title: "Al-Fatihah",
    trackCount: 2,
    queueActive: true,
    isPlaying: true,
    status: {
      currentItemId: "item-0",
      currentIndex: 0,
      duration: 12,
      currentTime: 3,
      isLoaded: true,
      isBuffering: false,
    } as AudioPlaylistStatus & { currentItemId: string },
    requestPlayback:
      mockJestApi.fn<ReturnType<typeof useQuranAudio>["requestPlayback"]>(),
    play: mockJestApi.fn<() => Promise<void>>().mockResolvedValue(undefined),
    playQueue: mockJestApi
      .fn<() => Promise<void>>()
      .mockResolvedValue(undefined),
    pause: mockJestApi.fn<() => Promise<void>>().mockResolvedValue(undefined),
    resume: mockJestApi.fn<() => Promise<void>>().mockResolvedValue(undefined),
    seek: mockJestApi
      .fn<(seconds: number, url: string) => Promise<void>>()
      .mockResolvedValue(undefined),
    next: mockJestApi.fn(),
    previous: mockJestApi.fn(),
    stop: mockJestApi.fn(),
  };
}
let audio: ReturnType<typeof audioState>;
beforeEach(() => {
  mockJestApi.clearAllMocks();
  audio = audioState();
  hook.mockReturnValue(audio);
});

it("shows playback and accessible controls with track boundary protection", () => {
  const screen = render(<QuranAudioPlayer />);
  expect(screen.getByText("Al-Fatihah")).toBeTruthy();
  expect(screen.getByText("0:03")).toBeTruthy();
  expect(screen.getByLabelText("player.previous")).toBeDisabled();
  fireEvent.press(screen.getByLabelText("player.next"));
  fireEvent.press(screen.getByLabelText("player.pause"));
  fireEvent.press(screen.getByLabelText("player.stop"));
  expect(audio.next).toHaveBeenCalledTimes(1);
  expect(audio.pause).toHaveBeenCalledTimes(1);
  expect(audio.stop).toHaveBeenCalledTimes(1);
});

it("allows resuming paused or buffering recitation", () => {
  audio.isPlaying = false;
  audio.status.isBuffering = true;
  const screen = render(<QuranAudioPlayer />);
  fireEvent.press(screen.getByLabelText("player.play"));
  expect(audio.resume).toHaveBeenCalledTimes(1);
});

it("seeks only when the slider is released and resets a draft on verse changes", () => {
  const screen = render(<QuranAudioPlayer />);
  const slider = screen.getByLabelText("player.seek");
  fireEvent(slider, "slidingStart", 3);
  fireEvent(slider, "valueChange", 8);
  expect(screen.getByText("0:08")).toBeTruthy();
  expect(audio.seek).not.toHaveBeenCalled();
  fireEvent(slider, "slidingComplete", 8);
  expect(audio.seek).toHaveBeenCalledWith(8, "item-0");
  fireEvent(slider, "slidingStart", 8);
  audio.activeUrl = "two.mp3";
  audio.status = {
    ...audio.status,
    currentItemId: "item-1",
    currentIndex: 1,
    currentTime: 0,
  };
  screen.rerender(<QuranAudioPlayer />);
  expect(screen.queryByText("0:08")).toBeNull();
  expect(screen.getByLabelText("player.next")).toBeDisabled();
});

it("hides the panel when playback is stopped", () => {
  hook.mockReturnValue({ ...audio, activeUrl: null });
  const screen = render(<QuranAudioPlayer />);
  expect(screen.queryByText("Al-Fatihah")).toBeNull();
});
