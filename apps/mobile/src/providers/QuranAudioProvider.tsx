import type {
  AudioPlayer,
  AudioPlaylist,
  AudioPlaylistStatus,
  AudioStatus,
} from "expo-audio";
import {
  createAudioPlayer,
  createAudioPlaylist,
  setAudioModeAsync,
} from "expo-audio";
import i18n from "@/i18n";
import { loadQuranArtwork } from "@/lib/quran/audio-artwork";
import { Alert } from "react-native";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

type PlaybackStatus = (AudioStatus | AudioPlaylistStatus) & {
  // Android playlist errors are emitted at runtime but omitted from Expo types.
  error?: string | { message?: string; code?: number } | null;
  currentItemId?: string;
};

type PlaybackIntent = {
  isCurrent: () => boolean;
  playQueue: (
    urls: string[],
    title?: string,
    startIndex?: number,
  ) => Promise<void>;
};

type QuranAudioContextValue = {
  activeUrl: string | null;
  queueActive: boolean;
  status: PlaybackStatus | null;
  title: string | null;
  trackCount: number;
  isPlaying: boolean;
  requestPlayback: () => PlaybackIntent;
  resume: () => Promise<void>;
  next: () => void;
  previous: () => void;
  seek: (seconds: number, expectedItemId: string) => Promise<void>;
  stop: () => void;
  play: (url: string, title?: string) => Promise<void>;
  playQueue: (
    urls: string[],
    title?: string,
    startIndex?: number,
  ) => Promise<void>;
  pause: () => Promise<void>;
};

const QuranAudioContext = createContext<QuranAudioContextValue | null>(null);

export function QuranAudioProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const playbackRef = useRef<AudioPlayer | AudioPlaylist | null>(null);
  const subscriptionRef = useRef<{ remove: () => void } | null>(null);
  const sourcesRef = useRef<string[]>([]);
  const queueRef = useRef(false);
  const finishedRef = useRef(false);
  const requestRef = useRef(0);
  const titleRef = useRef<string | null>(null);
  const [title, setTitle] = useState<string | null>(null);
  const [trackCount, setTrackCount] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [status, setStatus] = useState<PlaybackStatus | null>(null);
  const [activeUrl, setActiveUrl] = useState<string | null>(null);
  const [queueActive, setQueueActive] = useState(false);

  const releasePlayback = useCallback(() => {
    subscriptionRef.current?.remove();
    subscriptionRef.current = null;
    const playlist = playbackRef.current;
    playbackRef.current = null;
    if (playlist) {
      playlist.pause();
      playlist.clearLockScreenControls();
      playlist.release();
    }
  }, []);

  useEffect(
    () => () => {
      requestRef.current += 1;
      releasePlayback();
    },
    [releasePlayback],
  );

  const startPlayback = useCallback(
    async (
      urls: string[],
      isQueue: boolean,
      title?: string,
      startIndex?: number,
      intent?: number,
    ) => {
      if (intent !== undefined && intent !== requestRef.current) return;
      if (urls.length === 0) return;
      if (
        startIndex !== undefined &&
        (!Number.isInteger(startIndex) ||
          startIndex < 0 ||
          startIndex >= urls.length)
      ) {
        throw new Error("Invalid Quran audio starting index");
      }
      const request = intent ?? ++requestRef.current;
      // Configure the session before playback, including the first play request.
      const [artworkUrl] = await Promise.all([
        loadQuranArtwork(),
        setAudioModeAsync({
          playsInSilentMode: true,
          shouldPlayInBackground: true,
          interruptionMode: "doNotMix",
        }),
      ]);
      if (request !== requestRef.current) return;

      const existing = playbackRef.current;
      if (
        existing &&
        !finishedRef.current &&
        queueRef.current === isQueue &&
        urls.length === sourcesRef.current.length &&
        urls.every((url, index) => url === sourcesRef.current[index])
      ) {
        if (
          startIndex !== undefined &&
          "skipTo" in existing &&
          existing.currentIndex !== startIndex
        ) {
          existing.skipTo(startIndex);
          setActiveUrl(urls[startIndex]);
          setStatus(existing.currentStatus);
        }
        existing.play();
        setIsPlaying(true);
        return;
      }

      releasePlayback();
      sourcesRef.current = [...urls];
      queueRef.current = isQueue;
      finishedRef.current = false;
      setStatus(null);
      setActiveUrl(urls[startIndex ?? 0]);
      setQueueActive(isQueue);
      setIsPlaying(true);
      titleRef.current = title ?? i18n.t("quran.title");
      setTitle(titleRef.current);
      setTrackCount(urls.length);
      try {
        // Native queues advance without JavaScript, even while iOS suspends it.
        let playlist: AudioPlayer | AudioPlaylist;
        const handleStatus = (nextStatus: PlaybackStatus) => {
          if (playbackRef.current !== playlist) return;
          setStatus(nextStatus);
          if (
            nextStatus.playing ||
            (nextStatus.isLoaded && !nextStatus.isBuffering)
          ) {
            setIsPlaying(nextStatus.playing);
          }
          if (nextStatus.error) {
            releasePlayback();
            setQueueActive(false);
            setActiveUrl(null);
            setStatus(null);
            setIsPlaying(false);
            Alert.alert(i18n.t("quran.audioTitle"), i18n.t("quran.audioError"));
          } else if (nextStatus.didJustFinish) {
            finishedRef.current = true;
            setIsPlaying(false);
            setQueueActive(false);
            setActiveUrl(null);
            playlist.clearLockScreenControls();
          } else if (!finishedRef.current) {
            const index =
              "currentIndex" in nextStatus ? nextStatus.currentIndex : 0;
            setActiveUrl(sourcesRef.current[index] ?? null);
          }
        };
        if (isQueue) {
          playlist = createAudioPlaylist({ sources: urls, loop: "none" });
          playbackRef.current = playlist;
          if (startIndex !== undefined) playlist.skipTo(startIndex);
          subscriptionRef.current = playlist.addListener(
            "playlistStatusUpdate",
            handleStatus,
          );
        } else {
          playlist = createAudioPlayer(urls[0]);
          playbackRef.current = playlist;
          subscriptionRef.current = playlist.addListener(
            "playbackStatusUpdate",
            handleStatus,
          );
        }
        handleStatus(playlist.currentStatus);
        if (playbackRef.current !== playlist) return;
        playlist.setActiveForLockScreen(
          true,
          { title: titleRef.current, albumTitle: "Qalb", artworkUrl },
          {
            showNextTrack: isQueue,
            showPreviousTrack: isQueue,
            showSeekForward: !isQueue,
            showSeekBackward: !isQueue,
          },
        );
        playlist.play();
      } catch (error) {
        releasePlayback();
        setQueueActive(false);
        setActiveUrl(null);
        setStatus(null);
        setIsPlaying(false);
        throw error;
      }
    },
    [releasePlayback],
  );

  const play = useCallback(
    (url: string, title?: string) => startPlayback([url], false, title),
    [startPlayback],
  );
  const playQueue = useCallback(
    (urls: string[], title?: string, startIndex?: number) =>
      startPlayback(urls, true, title, startIndex),
    [startPlayback],
  );
  const requestPlayback = useCallback((): PlaybackIntent => {
    const request = ++requestRef.current;
    return {
      isCurrent: () => request === requestRef.current,
      playQueue: (urls, title, startIndex) =>
        startPlayback(urls, true, title, startIndex, request),
    };
  }, [startPlayback]);
  const pause = useCallback(async () => {
    requestRef.current += 1;
    // Keep system controls available so the user can resume while locked.
    playbackRef.current?.pause();
    setIsPlaying(false);
  }, []);

  const resume = useCallback(
    () =>
      startPlayback(
        sourcesRef.current,
        queueRef.current,
        titleRef.current ?? undefined,
      ),
    [startPlayback],
  );
  const next = useCallback(() => {
    const playback = playbackRef.current;
    if (
      playback &&
      "next" in playback &&
      playback.currentIndex < sourcesRef.current.length - 1
    ) {
      playback.next();
    }
  }, []);
  const previous = useCallback(() => {
    const playback = playbackRef.current;
    if (playback && "previous" in playback && playback.currentIndex > 0) {
      playback.previous();
    }
  }, []);
  const seek = useCallback(async (seconds: number, expectedItemId: string) => {
    const playback = playbackRef.current;
    if (!playback || !expectedItemId || !Number.isFinite(seconds)) return;
    const guardedPlayback = playback as typeof playback & {
      seekToIfCurrent?: (seconds: number, itemId: string) => Promise<boolean>;
    };
    // Older native hosts cannot provide the item guard. Never fall back to an
    // unguarded seek, which could target the next verse after a bridge delay.
    if (!guardedPlayback.seekToIfCurrent) return;
    if (
      (playback.currentStatus as PlaybackStatus).currentItemId !==
      expectedItemId
    )
      return;
    const duration = playback.duration;
    if (!Number.isFinite(duration) || duration <= 0) return;
    await guardedPlayback.seekToIfCurrent(
      Math.max(0, Math.min(seconds, duration)),
      expectedItemId,
    );
  }, []);
  const stop = useCallback(() => {
    requestRef.current += 1;
    releasePlayback();
    sourcesRef.current = [];
    titleRef.current = null;
    setActiveUrl(null);
    setQueueActive(false);
    setStatus(null);
    setTitle(null);
    setTrackCount(0);
    setIsPlaying(false);
  }, [releasePlayback]);

  return (
    <QuranAudioContext.Provider
      value={{
        activeUrl,
        queueActive,
        status,
        title,
        trackCount,
        isPlaying,
        requestPlayback,
        play,
        playQueue,
        pause,
        resume,
        next,
        previous,
        seek,
        stop,
      }}
    >
      {children}
    </QuranAudioContext.Provider>
  );
}

export function useQuranAudio() {
  const context = useContext(QuranAudioContext);
  if (!context) {
    throw new Error("useQuranAudio must be used inside QuranAudioProvider");
  }
  return context;
}
