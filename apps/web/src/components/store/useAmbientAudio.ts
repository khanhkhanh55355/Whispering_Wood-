'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AMBIENT_DEFAULT_VOLUME,
  AMBIENT_FADE_IN_MS,
  AMBIENT_FADE_OUT_MS,
  AMBIENT_TRACK_SRC,
  AMBIENT_TRACK_TITLE,
  clampVolume,
  computeFadeVolume,
  loadAmbientPreference,
  resolvePlayVolume,
  saveAmbientPreference,
  shouldSuspendPlayback,
  type AmbientPlaybackStatus,
} from './ambientAudio';

function safeLocalStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export interface AmbientAudioController {
  trackTitle: string;
  enabled: boolean;
  volume: number;
  status: AmbientPlaybackStatus;
  isPlaying: boolean;
  isAudible: boolean;
  togglePlayback: () => void;
  setVolume: (nextVolume: number) => void;
}

export function useAmbientAudio(pathname: string): AmbientAudioController {
  const [enabled, setEnabled] = useState(true);
  const [volume, setVolumeState] = useState(AMBIENT_DEFAULT_VOLUME);
  const [status, setStatus] = useState<AmbientPlaybackStatus>('armed');
  const [hydrated, setHydrated] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fadeRafRef = useRef<number | null>(null);
  const enabledRef = useRef(true);
  const volumeRef = useRef(AMBIENT_DEFAULT_VOLUME);
  const hasStartedRef = useRef(false);
  const suspendedRef = useRef(false);
  const activeVideosRef = useRef<Set<HTMLVideoElement>>(new Set());
  const playAttemptIdRef = useRef(0);

  const cancelFade = useCallback(() => {
    if (fadeRafRef.current !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(fadeRafRef.current);
      fadeRafRef.current = null;
    }
  }, []);

  const fadeTo = useCallback(
    (audio: HTMLAudioElement, targetVolume: number, durationMs: number, onComplete?: () => void) => {
      cancelFade();
      const end = clampVolume(targetVolume);
      const start = clampVolume(audio.volume);
      if (durationMs <= 0 || Math.abs(start - end) < 0.001 || typeof window === 'undefined') {
        audio.volume = end;
        onComplete?.();
        return;
      }
      const startTime = performance.now();
      const tick = (now: number) => {
        const elapsed = now - startTime;
        audio.volume = computeFadeVolume(start, end, elapsed, durationMs);
        if (elapsed < durationMs) {
          fadeRafRef.current = window.requestAnimationFrame(tick);
        } else {
          fadeRafRef.current = null;
          audio.volume = end;
          onComplete?.();
        }
      };
      fadeRafRef.current = window.requestAnimationFrame(tick);
    },
    [cancelFade],
  );

  const ensureAudio = useCallback(() => {
    if (audioRef.current) return audioRef.current;
    const el = new Audio(AMBIENT_TRACK_SRC);
    el.loop = true;
    el.preload = 'none';
    el.volume = 0;
    el.addEventListener('error', () => {
      cancelFade();
      hasStartedRef.current = false;
      setStatus('error');
    });
    audioRef.current = el;
    return el;
  }, [cancelFade]);

  const pruneActiveVideos = useCallback(() => {
    const videos = activeVideosRef.current;
    for (const video of Array.from(videos)) {
      if (!video.isConnected || video.paused || video.ended) {
        videos.delete(video);
      }
    }
    return videos.size;
  }, []);

  const startPlayback = useCallback(
    async (targetVolume: number, fadeMs: number) => {
      const attemptId = ++playAttemptIdRef.current;
      const audio = ensureAudio();
      if (audio.paused) {
        audio.volume = 0;
      }
      try {
        await audio.play();
      } catch {
        if (attemptId === playAttemptIdRef.current && enabledRef.current) {
          setStatus(prev => (prev === 'error' ? 'error' : 'armed'));
        }
        return false;
      }
      if (attemptId !== playAttemptIdRef.current || !enabledRef.current || suspendedRef.current) {
        audio.pause();
        return false;
      }
      hasStartedRef.current = true;
      setStatus('playing');
      fadeTo(audio, targetVolume, fadeMs);
      return true;
    },
    [ensureAudio, fadeTo],
  );

  const stopPlayback = useCallback(
    (fadeMs: number, nextStatus: AmbientPlaybackStatus) => {
      playAttemptIdRef.current += 1;
      const audio = audioRef.current;
      setStatus(nextStatus);
      if (!audio || audio.paused) {
        cancelFade();
        return;
      }
      fadeTo(audio, 0, fadeMs, () => {
        audio.pause();
      });
    },
    [cancelFade, fadeTo],
  );

  const syncSuspension = useCallback(() => {
    if (typeof document === 'undefined') return;
    const suspended = shouldSuspendPlayback({
      documentHidden: document.hidden,
      activeVideoCount: pruneActiveVideos(),
    });
    const wasSuspended = suspendedRef.current;
    suspendedRef.current = suspended;
    if (!enabledRef.current) return;

    if (suspended && !wasSuspended) {
      if (audioRef.current && !audioRef.current.paused) {
        stopPlayback(AMBIENT_FADE_OUT_MS, 'paused');
      }
    } else if (!suspended && wasSuspended && hasStartedRef.current) {
      void startPlayback(volumeRef.current, AMBIENT_FADE_IN_MS);
    }
  }, [pruneActiveVideos, startPlayback, stopPlayback]);

  // Hydrate saved user preference on mount (volume stays locked at 15%).
  useEffect(() => {
    const pref = loadAmbientPreference(safeLocalStorage());
    enabledRef.current = pref.enabled;
    volumeRef.current = AMBIENT_DEFAULT_VOLUME;
    setEnabled(pref.enabled);
    setVolumeState(AMBIENT_DEFAULT_VOLUME);
    setStatus(pref.enabled ? 'armed' : 'muted');
    setHydrated(true);
  }, []);

  // Arm first-gesture fade-in when enabled and not yet playing.
  useEffect(() => {
    if (!hydrated || !enabled || status !== 'armed') return;

    const handleFirstGesture = (event: Event) => {
      if (event.target instanceof Element && event.target.closest('[data-ambient-audio-root]')) {
        return;
      }
      if (
        event instanceof KeyboardEvent &&
        (event.key === 'Tab' || event.key === 'Escape' || event.metaKey || event.ctrlKey || event.altKey)
      ) {
        return;
      }
      if (
        typeof document !== 'undefined' &&
        shouldSuspendPlayback({
          documentHidden: document.hidden,
          activeVideoCount: pruneActiveVideos(),
        })
      ) {
        suspendedRef.current = true;
        setStatus('paused');
        return;
      }
      void startPlayback(volumeRef.current, AMBIENT_FADE_IN_MS);
    };

    window.addEventListener('pointerdown', handleFirstGesture, { capture: true, passive: true });
    window.addEventListener('keydown', handleFirstGesture, { capture: true });
    return () => {
      window.removeEventListener('pointerdown', handleFirstGesture, { capture: true });
      window.removeEventListener('keydown', handleFirstGesture, { capture: true });
    };
  }, [enabled, hydrated, pruneActiveVideos, startPlayback, status]);

  // Pause automatically on hidden tab or while any page <video> plays.
  useEffect(() => {
    const onVisibility = () => syncSuspension();
    const onVideoPlay = (event: Event) => {
      if (event.target instanceof HTMLVideoElement) {
        activeVideosRef.current.add(event.target);
        syncSuspension();
      }
    };
    const onVideoStop = (event: Event) => {
      if (event.target instanceof HTMLVideoElement) {
        activeVideosRef.current.delete(event.target);
        syncSuspension();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('play', onVideoPlay, true);
    document.addEventListener('pause', onVideoStop, true);
    document.addEventListener('ended', onVideoStop, true);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('play', onVideoPlay, true);
      document.removeEventListener('pause', onVideoStop, true);
      document.removeEventListener('ended', onVideoStop, true);
    };
  }, [syncSuspension]);

  // Prune detached <video> elements when navigating between Storefront routes.
  useEffect(() => {
    syncSuspension();
  }, [pathname, syncSuspension]);

  // Clean up audio element and RAF when leaving Storefront layout (e.g. entering /admin).
  useEffect(() => {
    const videos = activeVideosRef.current;
    return () => {
      playAttemptIdRef.current += 1;
      cancelFade();
      videos.clear();
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, [cancelFade]);

  const togglePlayback = useCallback(() => {
    if (status === 'playing') {
      enabledRef.current = false;
      setEnabled(false);
      saveAmbientPreference({ enabled: false, volume: volumeRef.current }, safeLocalStorage());
      stopPlayback(AMBIENT_FADE_OUT_MS, 'muted');
      return;
    }

    const nextVolume = resolvePlayVolume(AMBIENT_DEFAULT_VOLUME);
    enabledRef.current = true;
    volumeRef.current = nextVolume;
    suspendedRef.current = false;
    setEnabled(true);
    setVolumeState(nextVolume);
    saveAmbientPreference({ enabled: true, volume: nextVolume }, safeLocalStorage());
    void startPlayback(nextVolume, AMBIENT_FADE_IN_MS);
  }, [startPlayback, status, stopPlayback]);

  const setVolume = useCallback(
    (nextVolume: number) => {
      const clamped = clampVolume(nextVolume);
      volumeRef.current = clamped;
      setVolumeState(clamped);
      saveAmbientPreference({ enabled: enabledRef.current, volume: clamped }, safeLocalStorage());
      cancelFade();
      if (audioRef.current && !audioRef.current.paused) {
        audioRef.current.volume = clamped;
      }
    },
    [cancelFade],
  );

  const isPlaying = status === 'playing';
  const isAudible = isPlaying && volume > 0;

  return {
    trackTitle: AMBIENT_TRACK_TITLE,
    enabled,
    volume,
    status,
    isPlaying,
    isAudible,
    togglePlayback,
    setVolume,
  };
}
