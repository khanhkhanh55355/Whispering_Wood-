'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Minus, Plus, Trash2, X } from 'lucide-react';
import { useAccount, useLocale } from '@/features/account/AppProviders';
import { useCart, basketKey } from '@/features/cart/useCart';
import { useResource } from '@/features/catalog/useResource';
import { PLACEHOLDER_COVER_URL, buildMediaLookup, resolveCoverMedia, resolveProductTitle } from '@/features/catalog/luxuryHelpers';
import { deckQuantity } from '@/features/cart/deckQuantity';
import { useStoreConfig } from '@/features/catalog/useStoreConfig';
import { ordersApi } from '@/lib/api/orders.api';
import { catalogApi } from '@/lib/api/catalog.api';
import { formatMoney } from '@/lib/format';
import { Button } from '@/components/ui/Button';
import { acquireBodyScrollLock } from '@/components/ui/Modal';
import { ProgressiveImage } from '@/components/ui/ProgressiveImage';
import { PendingOrderBanner } from '@/features/checkout/PendingOrders';
import { emitToast } from '@/lib/toast';

export function FreeShipProgressBar({ totalDecks }: { totalDecks: number }) {
  const { t } = useLocale();
  const unlocked = totalDecks >= 2;
  const remaining = Math.max(0, 2 - totalDecks);
  const pct = Math.min(100, (totalDecks / 2) * 100);
  return (
    <div className="ww-freeship-bar" data-unlocked={unlocked ? 'true' : undefined}>
      <p className="ww-freeship-label">
        {unlocked ? t('freeShipProgressUnlocked') : t('freeShipProgressRemaining').replace('{n}', String(remaining))}
      </p>
      <div className="ww-freeship-track" aria-hidden="true">
        <span className="ww-freeship-fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function QuantityStepper({
  value,
  disabled,
  ariaLabel,
  onChange,
  onRemove,
}: {
  value: number;
  disabled?: boolean;
  ariaLabel?: string;
  onChange: (next: number) => void;
  onRemove?: () => void;
}) {
  const { t } = useLocale();
  return (
    <div className="ww-qty-stepper" role="group" aria-label={ariaLabel ?? t('quantity')}>
      <button
        type="button"
        className="ww-qty-btn"
        aria-label={t('decreaseQty')}
        disabled={disabled || (!onRemove && value <= 1)}
        onClick={() => {
          if (value <= 1 && onRemove) {
            onRemove();
            return;
          }
          onChange(Math.max(1, value - 1));
        }}
      >
        <Minus size={14} aria-hidden="true" />
      </button>
      <input
        key={value}
        name="quantity"
        className="ww-qty-input tabular-nums"
        type="number"
        min={onRemove ? 0 : 1}
        max={1000}
        step={1}
        aria-label={ariaLabel ?? t('quantity')}
        defaultValue={value}
        disabled={disabled}
        onBlur={event => {
          const parsed = Number(event.target.value);
          if (onRemove && Number.isInteger(parsed) && parsed === 0) {
            onRemove();
          } else if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 1000 && parsed !== value) {
            onChange(parsed);
          } else {
            event.target.value = String(value);
          }
        }}
      />
      <button
        type="button"
        className="ww-qty-btn"
        aria-label={t('increaseQty')}
        disabled={disabled || value >= 1000}
        onClick={() => onChange(Math.min(1000, value + 1))}
      >
        <Plus size={14} aria-hidden="true" />
      </button>
    </div>
  );
}

export function CartDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const cart = useCart();
  const { user } = useAccount();
  const { t, locale, errorText } = useLocale();
  const [failure, setFailure] = useState<Error | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const releaseScroll = acquireBodyScrollLock();
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      releaseScroll();
      if (previous?.isConnected) previous.focus();
    };
  }, [open]);

  const quote = useResource(
    () => ordersApi.validate({ items: cart.items, locale }).then(r => r.data),
    `drawer-cart:${JSON.stringify(cart.items)}:${locale}:${user?.id}`,
    open && cart.ready && cart.items.length > 0,
    { keepPreviousData: true },
  );

  const { config } = useStoreConfig();
  const totalItems = cart.items.reduce((sum, item) => sum + item.quantity, 0);
  const totalDecks = deckQuantity(quote.data, config?.categories);

  const suggestions = useResource(
    () => catalogApi.products({ stockMode: 'IN_STOCK', limit: 6, locale }, { quiet: true }).then(r => r.data).catch(() => []),
    `drawer-suggest:${locale}`,
    open && cart.items.length > 0 && totalDecks < 2,
  );

  const mediaCatalog = useResource(
    async () => {
      const [productsRes, combosRes] = await Promise.all([
        catalogApi.products({ limit: 100, locale }, { quiet: true }).then(r => r.data).catch(() => []),
        catalogApi.combos({ limit: 50 }, { quiet: true }).then(r => r.data).catch(() => []),
      ]);
      return { products: productsRes, combos: combosRes };
    },
    `drawer-media:${locale}`,
    open && cart.items.length > 0,
  );

  const mediaLookup = useMemo(
    () => buildMediaLookup(mediaCatalog.data?.products ?? [], mediaCatalog.data?.combos ?? []),
    [mediaCatalog.data],
  );

  if (!open) return null;

  const inCartVariantIds = new Set(cart.items.map(i => i.variantId).filter(Boolean));
  const crossSell = (suggestions.data ?? [])
    .filter(p => p.variants.some(v => v.stockMode === 'IN_STOCK' && !inCartVariantIds.has(v.id)))
    .slice(0, 2);

  return (
    <dialog ref={dialogRef} className="ww-drawer-backdrop" aria-label={t('cartDrawerTitle')}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onKeyDown={event => {
        if (event.key !== 'Tab') return;
        const controls = [...event.currentTarget.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')]
          .filter(element => element.getClientRects().length > 0);
        const first = controls[0]; const last = controls.at(-1);
        if (first && last && ((!event.shiftKey && document.activeElement === last) || (event.shiftKey && document.activeElement === first))) {
          event.preventDefault(); (event.shiftKey ? last : first).focus();
        }
      }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <aside className="ww-cart-drawer">
        <header className="ww-cart-drawer-head">
          <div>
            <p className="ww-eyebrow">{t('cartEyebrow')}</p>
            <h2>{t('cartDrawerTitle')} ({totalItems})</h2>
          </div>
          <button type="button" className="ww-header-icon" aria-label={t('close')} onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        {cart.items.length > 0 && <FreeShipProgressBar totalDecks={totalDecks} />}

        <div className="ww-cart-drawer-body">
          <PendingOrderBanner compact onNavigate={onClose} />
          {!cart.ready ? (
            <p className="ww-muted">{t('loading')}</p>
          ) : !cart.items.length ? (
            <div className="ww-stack">
              <p className="ww-muted">{t('cartEmpty')}</p>
              <Link className="ww-button" href="/san-pham" onClick={onClose}>
                {t('exploreDecks')} ↗
              </Link>
            </div>
          ) : (
            <div className="ww-stack">
              {cart.items.map((item, idx) => {
                const lines = quote.data?.items.filter(line => (item.comboId ? line.comboId === item.comboId : !line.comboId && line.variantId === item.variantId)) ?? [];
                const lineSubtotal = lines.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0);
                const mediaEntry = item.comboId
                  ? mediaLookup.byComboId.get(item.comboId)
                  : item.variantId
                    ? mediaLookup.byVariantId.get(item.variantId)
                    : undefined;
                const thumbUrl = mediaEntry?.coverUrl ?? PLACEHOLDER_COVER_URL;
                const itemHref = mediaEntry
                  ? (item.comboId ? `/combo/${mediaEntry.slug}` : `/san-pham/${mediaEntry.slug}`)
                  : null;
                const thumbAlt = lines[0]?.productTitle ?? `${t('product')} ${idx + 1}`;
                return (
                  <article key={basketKey(item)} className="ww-drawer-line">
                    <div className="ww-drawer-line-main">
                      {itemHref ? (
                        <Link href={itemHref} onClick={onClose} className="ww-drawer-line-thumb" data-theme="dark" aria-label={thumbAlt}>
                          <ProgressiveImage src={thumbUrl} cloudinaryWidth={160} width={56} height={72} alt={thumbAlt} loading="lazy" />
                        </Link>
                      ) : (
                        <span className="ww-drawer-line-thumb" data-theme="dark" aria-hidden="true">
                          <ProgressiveImage src={thumbUrl} cloudinaryWidth={160} width={56} height={72} alt="" loading="lazy" />
                        </span>
                      )}
                      <div className="ww-drawer-line-info">
                        {item.comboId && <p className="ww-eyebrow">COMBO</p>}
                        {lines.length ? (
                          lines.map((l, i) => (
                            <p key={i} className="ww-drawer-line-title">
                              {l.productTitle} · {l.variantName}
                            </p>
                          ))
                        ) : (
                          <p className="ww-muted">{t('product')} {idx + 1}</p>
                        )}
                        {lineSubtotal > 0 && <p className="ww-price tabular-nums">{formatMoney(lineSubtotal, locale)}</p>}
                      </div>
                    </div>
                    <div className="ww-drawer-line-controls">
                      <QuantityStepper
                        value={item.quantity}
                        disabled={cart.busy}
                        onChange={next => {
                          setFailure(null);
                          void cart.edit(item, next).catch(setFailure);
                        }}
                        onRemove={() => {
                          setFailure(null);
                          void cart.edit(item).catch(setFailure);
                        }}
                      />
                      <button
                        type="button"
                        className="ww-header-icon"
                        aria-label={t('remove')}
                        disabled={cart.busy}
                        onClick={() => {
                          setFailure(null);
                          void cart.edit(item).catch(setFailure);
                        }}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                  </article>
                );
              })}

              {failure && <p className="ww-error" role="alert">{errorText(failure)}</p>}
              {quote.error && <p className="ww-error" role="alert">{errorText(quote.error)}</p>}

              {crossSell.length > 0 && (
                <section className="ww-drawer-crosssell">
                  <p className="ww-eyebrow">{t('relatedDecks')}</p>
                  <div className="ww-stack">
                    {crossSell.map(deck => {
                      const v = deck.variants.find(item => item.stockMode === 'IN_STOCK' && !inCartVariantIds.has(item.id)) ?? deck.variants[0];
                      const img = resolveCoverMedia(deck.media);
                      if (!v) return null;
                      return (
                        <div key={deck.id} className="ww-drawer-suggest-row">
                          <Link href={`/san-pham/${deck.slug}`} onClick={onClose} className="ww-drawer-suggest-thumb" data-theme="dark">
                            <ProgressiveImage src={img} cloudinaryWidth={120} width={48} height={60} alt={resolveProductTitle(deck, locale)} loading="lazy" />
                          </Link>
                          <div className="ww-drawer-suggest-meta">
                            <Link href={`/san-pham/${deck.slug}`} onClick={onClose}>{resolveProductTitle(deck, locale)}</Link>
                            <span className="ww-price tabular-nums">{formatMoney(v.effectivePrice, locale)}</span>
                          </div>
                          <Button
                            variant="secondary"
                            disabled={cart.busy}
                            onClick={() => {
                              void cart.add({ variantId: v.id, quantity: 1, previousUnitPrice: v.effectivePrice }).then(() => {
                                emitToast({ message: t('addedToCart'), tone: 'gold', durationMs: 2200 });
                              }).catch(setFailure);
                            }}
                          >
                            +
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>

        {cart.items.length > 0 && (
          <footer className="ww-cart-drawer-foot">
            {quote.data && (
              <div className="ww-drawer-total">
                <span>{t('subtotal')}</span>
                <strong className="ww-price tabular-nums">{formatMoney(quote.data.finalAmount, locale)}</strong>
              </div>
            )}
            <div className="ww-drawer-actions">
              <Link className="ww-button" href="/thanh-toan" onClick={onClose}>
                {t('checkout')} ↗
              </Link>
              <Link className="ww-text-link" href="/gio-hang" onClick={onClose}>
                {t('viewFullCart')}
              </Link>
            </div>
          </footer>
        )}
      </aside>
    </dialog>
  );
}
