'use client';
import { useLocale } from '@/features/account/AppProviders';
import { formatMoney } from '@/lib/format';
import type { OrderPreview, ShippingMethod } from '@/types/orders.types';
import { useStoreConfig } from '@/features/catalog/useStoreConfig';
import { deckQuantity } from '@/features/cart/deckQuantity';
export function ShippingNotices({ quote, shippingMethod = 'SPX_STANDARD' }: { quote: OrderPreview; shippingMethod?: ShippingMethod }) {
  const { t } = useLocale();
  const { config } = useStoreConfig();
  const quantity = deckQuantity(quote, config?.categories);
  const warnings = { PRICE_CHANGED: t('priceChanged'), WAIT_FOR_ALL_ITEMS: t('mixedOrder'), GUEST_ORDER_NOT_ALLOWED: t('orderLogin') };
  return <div className="ww-stack"><div className="ww-notice ww-success">{shippingMethod === 'EXPRESS_HCM' ? t('expressHint') : quote.isFreeShipApplied ? t('freeShipApplied') : t('freeShipProgressRemaining').replace('{n}', String(Math.max(0, 2 - quantity)))}{shippingMethod === 'SPX_STANDARD' && <progress max={2} value={quote.isFreeShipApplied ? 2 : Math.min(1, quantity)} aria-label={t('shippingShort')} />}</div>{quote.hasOrderItem && <div className="ww-notice ww-price">{t('mixedOrder')} · {quote.expectedEtaText ?? '—'}</div>}{quote.warnings.filter(warning => warning !== 'WAIT_FOR_ALL_ITEMS').map(warning => <p className="ww-notice" key={warning}>{warnings[warning as keyof typeof warnings] ?? t('validationTitle')}</p>)}</div>;
}
export function CartSummary({ quote }: { quote: OrderPreview }) {
  const { t, locale } = useLocale();
  return <section className="ww-summary ww-panel"><h2>{t('summary')}</h2><dl><div><dt>{t('subtotal')}</dt><dd>{formatMoney(quote.subtotal, locale)}</dd></div><div><dt>{t('discount')} </dt><dd>−{formatMoney(quote.discountAmount, locale)}</dd></div><div><dt>{t('pointsUsed')}</dt><dd>{quote.pointsUsed}</dd></div><div className="ww-total"><dt>{t('total')}</dt><dd>{formatMoney(quote.finalAmount, locale)}</dd></div></dl><p className="ww-muted">{t('shippingPaymentHint')}</p></section>;
}
