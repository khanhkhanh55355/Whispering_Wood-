import type { ReactNode } from 'react';
export function Badge({ children, tone = 'celestial' }: { children: ReactNode; tone?: 'celestial' | 'error' | 'gold' | 'rose' }) {
  return <span className="ww-badge tabular-nums" style={{ color: `var(--accent-${tone})`, background: `var(--pill-${tone}-bg)` }}>{children}</span>;
}
