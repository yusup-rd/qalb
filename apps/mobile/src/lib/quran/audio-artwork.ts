import { Asset } from "expo-asset";
import Constants, { ExecutionEnvironment } from "expo-constants";

export async function loadQuranArtwork(): Promise<string | undefined> {
  try {
    const asset = Asset.fromModule(require("../../../assets/images/app/icon.png"));
    // Expo Go cannot load our patched native file-URL artwork loader. Metro
    // serves the same bundled image over HTTP while developing in Expo Go.
    if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
      return asset.uri;
    }
    await asset.downloadAsync();
    return asset.localUri ?? asset.uri;
  } catch (error) {
    console.warn("Could not load Quran playback artwork.", error);
    return undefined;
  }
}
