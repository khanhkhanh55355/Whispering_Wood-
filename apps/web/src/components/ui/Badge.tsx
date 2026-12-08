import type { ReactNode } from 'react';
export function Badge({ children, tone = 'celestial' }: { children: ReactNode; tone?: 'celestial' | 'teal' | 'error' | 'gold' | 'lavender' | 'rose' }) {
  return <span className="ww-badge tabular-nums" style={{ color: `var(--accent-${tone})`, background: `var(--pill-${tone}-bg)` }}>{children}</span>;
}
