'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useCart, basketKey } from './useCart';
import { useAccount, useLocale } from '@/features/account/AppProviders';
import { useResource } from '@/features/catalog/useResource';
import { PLACEHOLDER_COVER_URL, buildMediaLookup } from '@/features/catalog/luxuryHelpers';
import { catalogApi } from '@/lib/api/catalog.api';
import { deckQuantity } from '@/features/cart/deckQuantity';
import { useStoreConfig } from '@/features/catalog/useStoreConfig';
import { ordersApi } from '@/lib/api/orders.api';
import { CartSummary, ShippingNotices } from '@/components/store/CartSummary';
import { FreeShipProgressBar, QuantityStepper } from '@/components/store/CartDrawer';
import { StoreStates } from '@/components/store/StoreStates';
import { Button } from '@/components/ui/Button';
import { BoneSkeleton } from '@/components/ui/BoneSkeleton';
import { CartFixture } from '@/components/ui/SkeletonFixtures';
import { ProgressiveImage } from '@/components/ui/ProgressiveImage';

function CartRecovery({ cart }: { cart: ReturnType<typeof useCart> }) {
  const { t, errorText } = useLocale();
  const [error, setError] = useState<Error | null>(null);
  return (
    <section className="ww-stack">
      {cart.items.map((item, index) => (
        <div className="ww-panel ww-cart-line" key={basketKey(item)}>
          <p>{t('product')} {index + 1}</p>
          <QuantityStepper
            value={item.quantity}
            disabled={cart.busy}
            onChange={quantity => {
              void cart.edit(item, quantity).catch(setError);
            }}
            onRemove={() => {
              void cart.edit(item).catch(setError);
            }}
          />
          <Button variant="secondary" disabled={cart.busy} onClick={() => { void cart.edit(item).catch(setError); }}>
            {t('remove')}
          </Button>
        </div>
      ))}
      {error && <p className="ww-error" role="alert">{errorText(error)}</p>}
    </section>
  );
}

export function CartPage() {
  const cart = useCart();
  const { t, locale } = useLocale();
  const { user } = useAccount();
  const [failure, setFailure] = useState<Error | null>(null);
  const quote = useResource(
    () => ordersApi.validate({ items: cart.items, locale }).then(r => r.data),
    `cart:${JSON.stringify(cart.items)}:${locale}:${user?.id}`,
    cart.ready && cart.items.length > 0,
    { keepPreviousData: true },
  );
  const mediaCatalog = useResource(
    async () => {
      const [productsRes, combosRes] = await Promise.all([
        catalogApi.products({ limit: 100, locale }).then(r => r.data).catch(() => []),
        catalogApi.combos({ limit: 50 }).then(r => r.data).catch(() => []),
      ]);
      return { products: productsRes, combos: combosRes };
    },
    `cart-media:${locale}`,
    cart.ready && cart.items.length > 0,
  );
  const mediaLookup = useMemo(
    () => buildMediaLookup(mediaCatalog.data?.products ?? [], mediaCatalog.data?.combos ?? []),
    [mediaCatalog.data],
  );
  const { config } = useStoreConfig();
  const totalDecks = deckQuantity(quote.data, config?.categories);

  return (
    <main className="ww-store-page ww-stack">
      <header className="ww-section-head">
        <div>
          <p className="ww-eyebrow">{t('cartEyebrow')}</p>
          <h1>{t('cart')}</h1>
        </div>
      </header>
      {user?.role === 'MEMBER' && cart.guestCount > 0 && (
        <div className="ww-notice ww-stack"><p>{t('importGuestHint')}</p><Button variant="secondary" disabled={!cart.ready || cart.busy} onClick={() => { void cart.importGuest().catch(setFailure); }}>
          {t('importGuest')} ({cart.guestCount})
        </Button></div>
      )}
      {!user && (
        <p className="ww-notice">
          {t('guestCartNotice')} <Link className="ww-text-link" href="/dang-nhap?next=/gio-hang">{t('login')}</Link>
        </p>
      )}
      <StoreStates error={cart.error || failure} retry={cart.refresh} empty={cart.ready && !cart.items.length} emptyMessage="cartEmpty" />
      <StoreStates error={quote.error} retry={quote.retry} />
      {quote.error && <CartRecovery cart={cart} />}
      <BoneSkeleton name="store-cart-page" loading={(!cart.ready && !cart.error) || quote.loading} fixture={<CartFixture />}>
        {quote.data && (
          <>
            <FreeShipProgressBar totalDecks={totalDecks} />
            <ShippingNotices quote={quote.data} />
            <div className="ww-checkout-layout">
              <section className="ww-stack">
                {cart.items.map((item, index) => {
                  const lines = quote.data!.items.filter(line => (item.comboId ? line.comboId === item.comboId : !line.comboId && line.variantId === item.variantId));
                  const mediaEntry = item.comboId
                    ? mediaLookup.byComboId.get(item.comboId)
                    : item.variantId
                      ? mediaLookup.byVariantId.get(item.variantId)
                      : undefined;
                  const thumbUrl = mediaEntry?.coverUrl ?? PLACEHOLDER_COVER_URL;
                  const itemHref = mediaEntry
                    ? (item.comboId ? `/combo/${mediaEntry.slug}` : `/san-pham/${mediaEntry.slug}`)
                    : null;
                  const thumbAlt = lines[0]?.productTitle ?? `${t('product')} ${index + 1}`;
                  return (
                    <article className="ww-cart-line ww-panel" key={basketKey(item)}>
                      <div className="ww-cart-line-main">
                        {itemHref ? (
                          <Link href={itemHref} className="ww-drawer-line-thumb" data-theme="dark" aria-label={thumbAlt}>
                            <ProgressiveImage src={thumbUrl} cloudinaryWidth={160} width={56} height={72} alt={thumbAlt} loading="lazy" />
                          </Link>
                        ) : (
                          <span className="ww-drawer-line-thumb" data-theme="dark" aria-hidden="true">
                            <ProgressiveImage src={thumbUrl} cloudinaryWidth={160} width={56} height={72} alt="" loading="lazy" />
                          </span>
                        )}
                        <div>
                          <p className="ww-eyebrow">0{index + 1} {item.comboId ? ' / COMBO' : ''}</p>
                          {lines.map((line, i) => (
                            <p key={i}>{line.productTitle} · {line.variantName}{item.comboId ? ` × ${line.quantity}` : ''}</p>
                          ))}
                        </div>
                      </div>
                      <QuantityStepper
                        value={item.quantity}
                        disabled={cart.busy}
                        onChange={quantity => {
                          setFailure(null);
                          void cart.edit(item, quantity).catch(setFailure);
                        }}
                        onRemove={() => {
                          setFailure(null);
                          void cart.edit(item).catch(setFailure);
                        }}
                      />
                      <Button variant="secondary" disabled={cart.busy} onClick={() => { void cart.edit(item).catch(setFailure); }}>
                        {t('remove')}
                      </Button>
                    </article>
                  );
                })}
              </section>
              <CartSummary quote={quote.data} />
            </div>
            <div className="ww-actions">
              <Link className="ww-button" href="/thanh-toan">{t('checkout')} ↗</Link>
              <Link className="ww-text-link" href="/san-pham">{t('continueShopping')}</Link>
            </div>
          </>
        )}
      </BoneSkeleton>
    </main>
  );
}
