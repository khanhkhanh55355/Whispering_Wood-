/** Identity normalization only; preserve the original address for delivery/display. */
export function canonicalEmail(email: string): string {
  const normalized = email.trim().toLowerCase();
  const at = normalized.lastIndexOf('@');
  const local = normalized.slice(0, at);
  const domain = normalized.slice(at + 1);
  if (at > 0 && (domain === 'gmail.com' || domain === 'googlemail.com')) {
    return `${local.split('+')[0]!.replace(/\./g, '')}@gmail.com`;
  }
  return normalized;
}

export function sanitizeSearchQuery(q: string): string {
  const query = q.trim().slice(0, 100);
  return /^[%_\s]*$/.test(query) ? '' : query;
}
