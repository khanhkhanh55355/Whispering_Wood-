'use client';
import dynamic from 'next/dynamic';
import { useEffect, useId, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { MessageCircle } from 'lucide-react';
import { useLocale } from '@/features/account/AppProviders';

const FloatingLiveChatPanel = dynamic(
  () => import('./FloatingLiveChatPanel').then(mod => mod.FloatingLiveChatPanel),
  { ssr: false },
);

export function FloatingLiveChatWidget({ messengerUrl }: { messengerUrl?: string | null }) {
  const { t } = useLocale();
  const pathname = usePathname();
  const isCompactRoute = pathname === '/thanh-toan' || pathname === '/gio-hang';
  const [open, setOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);
  const [context, setContext] = useState<string>();
  const [productPreview, setProductPreview] = useState<{ title: string; slug: string } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    const show = (event: Event) => {
      const detail = (event as CustomEvent<{ productId?: string; productTitle?: string; productSlug?: string }>).detail;
      setContext(detail?.productId);
      setProductPreview(detail?.productTitle && detail?.productSlug ? { title: detail.productTitle, slug: detail.productSlug } : null);
      setHasOpened(true);
      setOpen(true);
    };
    window.addEventListener('ww:open-chat', show);
    return () => window.removeEventListener('ww:open-chat', show);
  }, []);

  const openChat = () => {
    setHasOpened(true);
    setOpen(true);
  };

  const close = () => {
    setOpen(false);
    requestAnimationFrame(() => trigger.current?.focus());
  };

  return (
    <div className="ww-chat" data-compact-route={isCompactRoute ? 'true' : undefined}>
      {hasOpened && (
        <FloatingLiveChatPanel
          id={id}
          open={open}
          context={context}
          productPreview={productPreview}
          messengerUrl={messengerUrl}
          onClose={close}
        />
      )}
      {!open && (
        <div className="flex justify-end">
          <button ref={trigger} className="ww-button ww-chat-launcher" onClick={openChat} aria-label={t('support')} aria-expanded={false} aria-controls={id}>
            <span className="ww-chat-launcher-dot" aria-hidden="true" />
            <MessageCircle size={18} aria-hidden="true" />
            <span className="hidden sm:inline">{t('support')}</span>
          </button>
        </div>
      )}
    </div>
  );
}
