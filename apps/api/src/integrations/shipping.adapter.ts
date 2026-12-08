export function spxTrackingUrl(trackingCode: string) {
  const url = new URL('https://spx.vn/track');
  url.searchParams.set('trackingNumber', trackingCode);
  return url.toString();
}
