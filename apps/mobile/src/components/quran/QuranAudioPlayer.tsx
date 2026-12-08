import { useQuranAudio } from "@/providers/QuranAudioProvider";
import { useTheme } from "@/providers/ThemeProvider";
import { FontAwesome6 as Fa } from "@expo/vector-icons";
import Slider from "@react-native-community/slider";
import type { ComponentProps } from "react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Alert, Pressable, Text, View } from "react-native";

function formatTime(seconds: number) {
  const total = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export function QuranAudioPlayer() {
  const { activeUrl, status } = useQuranAudio();
  if (!activeUrl) return null;
  // Reset a pending scrub when the native queue advances to another verse.
  return (
    <ActivePlayer key={`${status?.id}:${status?.currentItemId ?? activeUrl}`} />
  );
}

function ActivePlayer() {
  const {
    title,
    trackCount,
    status,
    isPlaying,
    resume,
    pause,
    next,
    previous,
    seek,
    stop,
  } = useQuranAudio();
  const { colors } = useTheme();
  const { t } = useTranslation(undefined, { keyPrefix: "quran" });
  const [draftTime, setDraftTime] = useState<number | null>(null);
  const dragging = useRef(false);
  const seekItem = useRef<string | null>(null);
  const currentIndex =
    status && "currentIndex" in status ? status.currentIndex : 0;
  const duration = Number.isFinite(status?.duration)
    ? Math.max(0, status?.duration ?? 0)
    : 0;
  const currentTime = Number.isFinite(status?.currentTime)
    ? Math.min(duration, Math.max(0, status?.currentTime ?? 0))
    : 0;
  const loading = isPlaying && (!status?.isLoaded || status.isBuffering);
  const canSeek = Boolean(
    status?.isLoaded && status.currentItemId && duration > 0,
  );

  const reportError = () => Alert.alert(t("audioTitle"), t("audioError"));
  const run = (action: () => void | Promise<void>) => {
    try {
      Promise.resolve(action()).catch(reportError);
    } catch {
      reportError();
    }
  };

  return (
    <View className="bg-card border-border rounded-2xl border px-4 pt-3 pb-3">
      <View className="flex-row items-center gap-3">
        <View
          className="bg-primary-soft size-10 items-center justify-center rounded-xl"
          accessible={false}
        >
          {loading ? (
            <ActivityIndicator
              color={colors.primary}
              accessibilityLabel={t("audioLoading")}
            />
          ) : (
            <Fa name="book-quran" size={18} color={colors.primary} />
          )}
        </View>
        <View className="flex-1 gap-0.5">
          <Text
            className="text-foreground font-sans-semibold text-sm"
            numberOfLines={1}
          >
            {title}
          </Text>
          <Text className="text-muted-foreground font-sans-regular text-xs">
            {trackCount > 1
              ? t("player.trackPosition", {
                  current: currentIndex + 1,
                  total: trackCount,
                })
              : t("player.singleVerse")}
          </Text>
        </View>
        <Control label={t("player.stop")} icon="xmark" onPress={stop} />
      </View>
      <Slider
        accessibilityLabel={t("player.seek")}
        accessibilityValue={{
          min: 0,
          max: duration,
          now: draftTime ?? currentTime,
          text: `${formatTime(draftTime ?? currentTime)} / ${formatTime(duration)}`,
        }}
        style={{ height: 40 }}
        minimumValue={0}
        maximumValue={duration || 1}
        value={draftTime ?? currentTime}
        disabled={!canSeek}
        minimumTrackTintColor={colors.primary}
        maximumTrackTintColor={colors.border}
        thumbTintColor={colors.primary}
        onSlidingStart={(value) => {
          seekItem.current = status?.currentItemId ?? null;
          dragging.current = true;
          setDraftTime(value);
        }}
        onValueChange={(value) => {
          if (dragging.current) setDraftTime(value);
        }}
        onSlidingComplete={(value) => {
          dragging.current = false;
          setDraftTime(null);
          const itemId = seekItem.current;
          seekItem.current = null;
          if (itemId) run(() => seek(value, itemId));
        }}
      />
      <View className="-mt-1 flex-row justify-between" accessible={false}>
        <Text
          className="text-muted-foreground font-sans-medium text-xs"
          style={{ fontVariant: ["tabular-nums"] }}
        >
          {formatTime(draftTime ?? currentTime)}
        </Text>
        <Text
          className="text-muted-foreground font-sans-medium text-xs"
          style={{ fontVariant: ["tabular-nums"] }}
        >
          {formatTime(duration)}
        </Text>
      </View>
      <View className="flex-row items-center justify-center gap-6">
        <Control
          label={t("player.previous")}
          icon="backward-step"
          disabled={currentIndex <= 0}
          onPress={() => run(previous)}
        />
        <Control
          label={t(isPlaying ? "player.pause" : "player.play")}
          icon={isPlaying ? "pause" : "play"}
          prominent
          onPress={() => run(isPlaying ? pause : resume)}
        />
        <Control
          label={t("player.next")}
          icon="forward-step"
          disabled={currentIndex >= trackCount - 1}
          onPress={() => run(next)}
        />
      </View>
    </View>
  );
}

function Control({
  label,
  icon,
  onPress,
  disabled = false,
  prominent = false,
}: {
  label: string;
  icon: ComponentProps<typeof Fa>["name"];
  onPress: () => void;
  disabled?: boolean;
  prominent?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        width: prominent ? 48 : 44,
        height: prominent ? 48 : 44,
        borderRadius: 24,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: prominent ? colors.primary : "transparent",
        opacity: disabled ? 0.3 : pressed ? 0.6 : 1,
      })}
    >
      <Fa
        name={icon}
        size={prominent ? 19 : 17}
        color={prominent ? colors.primaryForeground : colors.foreground}
      />
    </Pressable>
  );
}
