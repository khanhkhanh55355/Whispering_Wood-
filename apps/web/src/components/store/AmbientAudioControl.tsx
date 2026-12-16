'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Music, Volume2, VolumeX } from 'lucide-react';
import { useLocale } from '@/features/account/AppProviders';
import type { MessageKey } from '@/lib/i18n';
import { useAmbientAudio } from './useAmbientAudio';

const STATUS_KEYS: Record<'armed' | 'playing' | 'paused' | 'muted' | 'error', MessageKey> = {
  armed: 'ambientMusicReady',
  playing: 'ambientMusicPlaying',
  paused: 'ambientMusicPaused',
  muted: 'ambientMusicMuted',
  error: 'ambientMusicUnavailable',
};

export function AmbientAudioControl({ pathname }: { pathname: string }) {
  const { t } = useLocale();
  const audio = useAmbientAudio(pathname);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const volumeId = useId();

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const volumePercent = Math.round(audio.volume * 100);
  const statusLabel = t(STATUS_KEYS[audio.status]);

  return (
    <div className="ww-audio-control" data-ambient-audio-root="true" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="ww-header-icon ww-audio-trigger"
        data-playing={audio.isPlaying ? 'true' : undefined}
        data-open={open ? 'true' : undefined}
        aria-label={t('ambientMusic')}
        aria-expanded={open}
        aria-haspopup="true"
        aria-controls={panelId}
        onClick={() => setOpen(prev => !prev)}
      >
        {audio.isAudible ? <Volume2 size={18} aria-hidden="true" /> : <VolumeX size={18} aria-hidden="true" />}
      </button>

      {open && (
        <div
          id={panelId}
          className="ww-audio-popover"
          role="region"
          aria-label={t('ambientMusic')}
        >
          <div className="ww-audio-head">
            <span className="ww-audio-note" aria-hidden="true">
              <Music size={15} />
            </span>
            <div className="ww-audio-meta">
              <div className="ww-audio-title">{audio.trackTitle}</div>
              <div className="ww-audio-status">{statusLabel}</div>
            </div>
          </div>

          <button
            type="button"
            className="ww-button ww-audio-toggle"
            data-variant={audio.isPlaying ? 'secondary' : undefined}
            onClick={audio.togglePlayback}
          >
            {audio.isPlaying ? <VolumeX size={15} aria-hidden="true" /> : <Volume2 size={15} aria-hidden="true" />}
            <span>{t(audio.isPlaying ? 'ambientMusicPause' : 'ambientMusicPlay')}</span>
          </button>

          <div className="ww-audio-volume-row">
            <label htmlFor={volumeId} className="ww-audio-volume-label">
              {t('ambientMusicVolume')}
            </label>
            <input
              id={volumeId}
              type="range"
              min={0}
              max={100}
              step={1}
              value={volumePercent}
              aria-label={t('ambientMusicVolume')}
              className="ww-audio-range"
              onChange={event => {
                const next = Number(event.target.value) / 100;
                audio.setVolume(next);
              }}
            />
            <span className="ww-audio-percent tabular-nums">{volumePercent}%</span>
          </div>
        </div>
      )}
    </div>
  );
}
