'use client';

import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { Moon, Sun } from 'lucide-react';
import { useLocale } from '@/features/account/AppProviders';

export interface ThemeToggleProps {
  compact?: boolean;
  className?: string;
}

type ViewTransitionDocument = Document & {
  startViewTransition?: (updateCallback: () => void) => { finished: Promise<void> };
};

/**
 * Chuyển đổi Dark/Light Mode đồng bộ với `data-theme` trên `<html>` và `localStorage`.
 * Dùng View Transitions API (crossfade mềm) khi trình duyệt hỗ trợ và người dùng không bật reduced-motion.
 */
export function ThemeToggle({ compact = false, className = '' }: ThemeToggleProps) {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const { t } = useLocale();

  useEffect(() => {
    let saved: string | null = null;
    try { saved = window.localStorage.getItem('ww-theme'); } catch { /* Storage may be unavailable in private mode. */ }
    const current = document.documentElement.getAttribute('data-theme');
    const resolved = saved === 'light' || saved === 'dark' ? saved : current === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', resolved);
    setTheme(resolved);
  }, []);

  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    const commitTheme = () => {
      document.documentElement.setAttribute('data-theme', next);
      try { window.localStorage.setItem('ww-theme', next); } catch { /* Theme still works for this visit. */ }
      setTheme(next);
    };

    const doc = document as ViewTransitionDocument;
    const reducedMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!reducedMotion && typeof doc.startViewTransition === 'function') {
      doc.startViewTransition(() => {
        flushSync(commitTheme);
      });
    } else {
      commitTheme();
    }
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={t(theme === 'dark' ? 'light' : 'dark')}
      title={t(theme === 'dark' ? 'light' : 'dark')}
      aria-pressed={theme === 'light'}
      className={`ww-button ${className}`}
      data-variant="secondary"
    >
      {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
      {!compact && <span>{t(theme === 'dark' ? 'light' : 'dark')}</span>}
    </button>
  );
}

export default ThemeToggle;
