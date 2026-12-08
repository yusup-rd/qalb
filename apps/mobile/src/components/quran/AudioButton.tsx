import { useQuranAudio } from "@/providers/QuranAudioProvider";
import { useTheme } from "@/providers/ThemeProvider";
import { loadQuranChapter } from "@/lib/quran/chapter-cache";
import type { AyahAudio } from "@/types/quran";
import { FontAwesome6 as Fa } from "@expo/vector-icons";
import NetInfo from "@react-native-community/netinfo";
import { useEffect, useRef, useState } from "react";
import { useSQLiteContext } from "expo-sqlite";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Alert } from "react-native";
import { SmoothPressable } from "../ui/animated/SmoothPressable";

export const AudioButton = ({
  audio,
  chapterId,
}: {
  audio: AyahAudio | null;
  chapterId: number;
}) => {
  const { colors } = useTheme();
  const { t } = useTranslation(undefined, { keyPrefix: "quran" });
  const { activeUrl, isPlaying, requestPlayback, resume, pause } =
    useQuranAudio();
  const db = useSQLiteContext();
  const [requesting, setRequesting] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  if (!audio?.url) return null;

  const isActive = activeUrl === audio.url;
  const playing = isActive && isPlaying;
  const isLoading = requesting;

  return (
    <SmoothPressable
      accessibilityLabel={
        isLoading
          ? t("audioLoading")
          : playing
            ? t("audioPause")
            : t("audioPlay")
      }
      disabled={isLoading}
      className="bg-primary-soft size-9 items-center justify-center rounded-full"
      onPress={async () => {
        if (playing) {
          await pause();
          return;
        }
        if (isActive) {
          try {
            await resume();
          } catch {
            Alert.alert(t("audioTitle"), t("audioError"));
          }
          return;
        }

        const intent = requestPlayback();
        setRequesting(true);

        try {
          const { isConnected } = await NetInfo.fetch();
          if (!mounted.current || !intent.isCurrent()) return;
          if (isConnected === false) {
            Alert.alert(t("audioTitle"), t("audioOffline"));
            return;
          }

          const { chapter, verses } = await loadQuranChapter(db, chapterId);
          if (!mounted.current || !intent.isCurrent()) return;
          const urls = verses.flatMap((verse) =>
            verse.audio?.url ? [verse.audio.url] : [],
          );
          const index = urls.indexOf(audio.url);
          if (index < 0) throw new Error("Verse audio not found in chapter");
          await intent.playQueue(urls, chapter.nameSimple, index);
        } catch {
          if (mounted.current && intent.isCurrent())
            Alert.alert(t("audioTitle"), t("audioError"));
        } finally {
          if (mounted.current) setRequesting(false);
        }
      }}
    >
      {isLoading ? (
        <ActivityIndicator size="small" color={colors.primary} />
      ) : (
        <Fa
          name={playing ? "pause" : "play"}
          size={13}
          color={colors.primary}
        />
      )}
    </SmoothPressable>
  );
};
