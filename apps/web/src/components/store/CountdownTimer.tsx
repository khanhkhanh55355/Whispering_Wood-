'use client';
import { useEffect, useRef, useState } from 'react';
export function CountdownTimer({ until, onExpire }: { until: string; onExpire?: () => void }) {
  const [seconds, setSeconds] = useState<number | null>(null);
  const expire = useRef(onExpire); expire.current = onExpire;
  useEffect(() => {
    let notified = false;
    const tick = () => { const left = Math.max(0, Math.ceil((Date.parse(until) - Date.now()) / 1000)); setSeconds(Number.isFinite(left) ? left : 0); if (left <= 0 && !notified) { notified = true; expire.current?.(); } };
    tick(); const timer = setInterval(tick, 1000); return () => clearInterval(timer);
  }, [until]);
  return <time className="tabular-nums" dateTime={until}>{seconds === null ? '—' : `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`}</time>;
}
