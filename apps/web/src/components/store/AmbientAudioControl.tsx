'use client';

import { Volume2, VolumeX } from 'lucide-react';
import { useLocale } from '@/features/account/AppProviders';
import { useAmbientAudio } from './useAmbientAudio';

export function AmbientAudioControl({
  pathname,
  compact = false,
}: {
  pathname: string;
  compact?: boolean;
}) {
  const { t } = useLocale();
  const audio = useAmbientAudio(pathname);
  const label = `${t('ambientMusic')}: ${t(audio.isPlaying ? 'ambientMusicPause' : 'ambientMusicPlay')}`;
  const iconSize = compact ? 13 : 18;

  return (
    <div className="ww-audio-control" data-ambient-audio-root="true">
      <button
        type="button"
        className={`ww-header-icon ww-audio-trigger${compact ? ' ww-header-mini-btn' : ''}`}
        data-playing={audio.isPlaying ? 'true' : undefined}
        aria-label={label}
        title={label}
        aria-pressed={audio.isPlaying}
        onClick={audio.togglePlayback}
      >
        {audio.isAudible ? (
          <Volume2 size={iconSize} aria-hidden="true" />
        ) : (
          <VolumeX size={iconSize} aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
