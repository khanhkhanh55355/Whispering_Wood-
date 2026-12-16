'use client';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { Button } from './Button';
import { useLocale } from '@/features/account/AppProviders';
export function Modal({ open, title, onClose, children, closeLabel, size = "md" }: { open: boolean; title: string; onClose: () => void; children: ReactNode; closeLabel?: string; size?: "md" | "lg" | "xl" }) {
  const { t } = useLocale();
  const ref = useRef<HTMLDialogElement>(null); const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    const previous = document.activeElement as HTMLElement | null;
    dialog.showModal(); const overflow = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { dialog.close(); document.body.style.overflow = overflow; previous?.focus(); };
  }, [open]);
  return <dialog ref={ref} aria-labelledby={titleId} className="ww-modal" data-size={size} onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="ww-modal-heading"><h2 id={titleId}>{title}</h2><Button variant="secondary" onClick={onClose} aria-label={closeLabel ?? t('close')}><X size={18} aria-hidden="true" /></Button></div>{children}
  </dialog>;
}
