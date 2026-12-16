import type { ShippingProvider } from './ports';
function spxTrackingUrlImpl(trackingCode: string) {
  const url = new URL('https://spx.vn/track');
  url.searchParams.set('trackingNumber', trackingCode);
  return url.toString();
}

export const spxShippingProvider = {
  buildTrackingUrl: spxTrackingUrlImpl,
} satisfies ShippingProvider;
export const spxTrackingUrl: typeof spxTrackingUrlImpl = (...args) =>
  spxShippingProvider.buildTrackingUrl(...args);
