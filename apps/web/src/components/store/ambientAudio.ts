export const AMBIENT_TRACK_TITLE = 'Leaving with the Wind';
export const AMBIENT_TRACK_SRC = '/assets/audio/lorenzobuczek-leaving-with-the-wind-160935.mp3';
export const AMBIENT_STORAGE_KEY = 'ww-ambient-audio';
export const AMBIENT_DEFAULT_VOLUME = 0.25;
export const AMBIENT_FADE_IN_MS = 1500;
export const AMBIENT_FADE_OUT_MS = 400;

export interface AmbientAudioPreference {
  enabled: boolean;
  volume: number;
}

export type AmbientPlaybackStatus = 'armed' | 'playing' | 'paused' | 'muted' | 'error';

export function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return AMBIENT_DEFAULT_VOLUME;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return Math.round(value * 100) / 100;
}

export function loadAmbientPreference(
  storage?: Pick<Storage, 'getItem'> | null,
): AmbientAudioPreference {
  const defaults: AmbientAudioPreference = {
    enabled: true,
    volume: AMBIENT_DEFAULT_VOLUME,
  };
  if (!storage) return defaults;
  try {
    const raw = storage.getItem(AMBIENT_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<{ enabled: unknown; volume: unknown }> | null;
    if (!parsed || typeof parsed !== 'object') return defaults;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      volume: typeof parsed.volume === 'number' ? clampVolume(parsed.volume) : AMBIENT_DEFAULT_VOLUME,
    };
  } catch {
    return defaults;
  }
}

export function saveAmbientPreference(
  pref: AmbientAudioPreference,
  storage?: Pick<Storage, 'setItem'> | null,
): void {
  if (!storage) return;
  try {
    storage.setItem(
      AMBIENT_STORAGE_KEY,
      JSON.stringify({
        enabled: Boolean(pref.enabled),
        volume: clampVolume(pref.volume),
      }),
    );
  } catch {
    // Storage may be unavailable in private browsing or quota-restricted modes.
  }
}

export function computeFadeVolume(
  from: number,
  to: number,
  elapsedMs: number,
  durationMs: number,
): number {
  const start = clampVolume(from);
  const end = clampVolume(to);
  if (durationMs <= 0) return end;
  const progress = Math.min(1, Math.max(0, elapsedMs / durationMs));
  const value = start + (end - start) * progress;
  return Math.min(1, Math.max(0, Math.round(value * 10000) / 10000));
}

export function shouldSuspendPlayback(input: {
  documentHidden: boolean;
  activeVideoCount: number;
}): boolean {
  return input.documentHidden || input.activeVideoCount > 0;
}

export function resolvePlayVolume(currentVolume: number): number {
  const clamped = clampVolume(currentVolume);
  return clamped <= 0 ? AMBIENT_DEFAULT_VOLUME : clamped;
}
