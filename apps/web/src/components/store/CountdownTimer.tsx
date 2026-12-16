'use client';
import { useEffect, useRef, useState } from 'react';
import { useLocale } from '@/features/account/AppProviders';
export function CountdownTimer({
  until,
  onExpire,
  onTick,
}: {
  until: string;
  onExpire?: () => void;
  onTick?: (secondsLeft: number) => void;
}) {
  const { locale } = useLocale();
  const [seconds, setSeconds] = useState<number | null>(null);
  const expire = useRef(onExpire);
  expire.current = onExpire;
  const tickCb = useRef(onTick);
  tickCb.current = onTick;
  useEffect(() => {
    let notified = false;
    const tick = () => {
      const left = Math.max(0, Math.ceil((Date.parse(until) - Date.now()) / 1000));
      const safe = Number.isFinite(left) ? left : 0;
      setSeconds(safe);
      tickCb.current?.(safe);
      if (safe <= 0 && !notified) {
        notified = true;
        expire.current?.();
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [until]);
  const urgent = seconds !== null && seconds > 0 && seconds <= 120;
  return (
    <time className="ww-countdown tabular-nums" data-urgent={urgent ? 'true' : undefined} dateTime={until}>
      {seconds === null ? '—' : seconds >= 86400 ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(until)) + ' (UTC+7)' : `${seconds >= 3600 ? `${String(Math.floor(seconds / 3600)).padStart(2, '0')}:` : ''}${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`}
    </time>
  );
}
