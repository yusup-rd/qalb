import { beforeEach, expect, it, jest as mockJestApi } from "@jest/globals";
import { Asset } from "expo-asset";
import Constants from "expo-constants";
import { loadQuranArtwork } from "./audio-artwork";

// @ts-ignore Jest hoists this global call before the imports.
jest.mock("expo-asset", () => ({ Asset: { fromModule: mockJestApi.fn() } }));
// @ts-ignore Jest hoists this global call before the imports.
jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { executionEnvironment: "standalone" },
  ExecutionEnvironment: { StoreClient: "storeClient" },
}));

const asset = {
  uri: "http://metro/icon.png",
  localUri: "file:///qalb-icon.png",
  downloadAsync: mockJestApi.fn<() => Promise<Asset>>(),
};
beforeEach(() => {
  mockJestApi.restoreAllMocks();
  mockJestApi.clearAllMocks();
  Object.assign(Constants, { executionEnvironment: "standalone" });
  mockJestApi
    .mocked(Asset.fromModule)
    .mockReturnValue(asset as unknown as Asset);
  asset.downloadAsync.mockResolvedValue(asset as unknown as Asset);
});

it("uses the downloaded bundled icon in Qalb builds", async () => {
  expect(await loadQuranArtwork()).toBe("file:///qalb-icon.png");
  expect(asset.downloadAsync).toHaveBeenCalledTimes(1);
});
it("uses the Metro asset URL in Expo Go where native patches cannot run", async () => {
  Object.assign(Constants, { executionEnvironment: "storeClient" });
  expect(await loadQuranArtwork()).toBe("http://metro/icon.png");
  expect(asset.downloadAsync).not.toHaveBeenCalled();
});
it("allows audio to start if optional artwork cannot be loaded", async () => {
  mockJestApi.spyOn(console, "warn").mockImplementation(() => {});
  asset.downloadAsync.mockRejectedValueOnce(new Error("No artwork"));
  expect(await loadQuranArtwork()).toBeUndefined();
});
