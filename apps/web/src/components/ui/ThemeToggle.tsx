'use client';

import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

export interface ThemeToggleProps {
  compact?: boolean;
  className?: string;
}

/**
 * Chuyển đổi Dark/Light Mode đồng bộ với `data-theme` trên `<html>` và `localStorage`.
 */
export function ThemeToggle({ compact = false, className = '' }: ThemeToggleProps) {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  useEffect(() => {
    const saved = window.localStorage.getItem('ww-theme');
    const current = document.documentElement.getAttribute('data-theme');
    const resolved = saved === 'light' || saved === 'dark' ? saved : current === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', resolved);
    setTheme(resolved);
  }, []);

  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    window.localStorage.setItem('ww-theme', next);
    setTheme(next);
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={theme === 'dark' ? 'Chuyển sang Light Mode' : 'Chuyển sang Dark Mode'}
      className={`inline-flex min-h-[40px] items-center gap-2 border px-3 py-1.5 text-xs font-medium tracking-wider uppercase transition-colors cursor-pointer ${className}`}
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
        color: 'var(--text-secondary)',
        borderRadius: '2px',
      }}
    >
      {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
      {!compact && <span className="font-mono-meta">{theme === 'dark' ? 'LIGHT' : 'DARK'}</span>}
    </button>
  );
}

export default ThemeToggle;
