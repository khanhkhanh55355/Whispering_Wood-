'use client';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { Button } from './Button';
import { useLocale } from '@/features/account/AppProviders';

const openDialogStack: HTMLDialogElement[] = [];
let savedBodyOverflow: string | null = null;

export function Modal({
  open,
  title,
  onClose,
  children,
  closeLabel,
  size = "md",
  variant = "modal",
  headerActions,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  closeLabel?: string;
  size?: "md" | "lg" | "xl";
  variant?: "modal" | "drawer";
  headerActions?: ReactNode;
}) {
  const { t } = useLocale();
  const ref = useRef<HTMLDialogElement>(null); const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    const previous = document.activeElement as HTMLElement | null;
    const underlying = openDialogStack[openDialogStack.length - 1];
    if (underlying && underlying !== dialog) {
      underlying.dataset.suspended = 'true';
    }
    if (openDialogStack.length === 0) {
      savedBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    openDialogStack.push(dialog);
    delete dialog.dataset.suspended;
    dialog.showModal();
    return () => {
      const idx = openDialogStack.lastIndexOf(dialog);
      if (idx !== -1) openDialogStack.splice(idx, 1);
      delete dialog.dataset.suspended;
      if (dialog.open) dialog.close();
      const nextTop = openDialogStack[openDialogStack.length - 1];
      if (nextTop) {
        delete nextTop.dataset.suspended;
      } else {
        document.body.style.overflow = savedBodyOverflow ?? '';
        savedBodyOverflow = null;
      }
      if (
        previous &&
        previous.isConnected &&
        previous !== document.body &&
        !previous.classList.contains('ww-skip')
      ) {
        previous.focus();
      }
    };
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className="ww-modal"
      data-size={size}
      data-variant={variant}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div className="ww-modal-heading">
        <h2 id={titleId}>{title}</h2>
        <div className="ww-modal-heading-actions">
          {headerActions}
          <Button variant="secondary" onClick={onClose} aria-label={closeLabel ?? t('close')}>
            <X size={18} aria-hidden="true" />
          </Button>
        </div>
      </div>
      {children}
    </dialog>
  );
}
