'use client';
import { useEffect, useState } from 'react';
import { useAccount } from '@/features/account/AppProviders';
import { ordersApi } from '@/lib/api/orders.api';
import type { BasketItem } from '@/types/orders.types';
export const GUEST_CART_KEY = 'ww-cart';
export function readGuestCart(): BasketItem[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(GUEST_CART_KEY) ?? 'null');
    const items = value && typeof value === 'object' && 'items' in value ? value.items : [];
    if (!Array.isArray(items)) return [];
    return items.filter((item): item is BasketItem => item && typeof item === 'object' && Number.isInteger(item.quantity) && item.quantity > 0 && item.quantity <= 1000 && (typeof item.variantId === 'string' || typeof item.comboId === 'string'));
  } catch { return []; }
}
export function writeGuestCart(items: BasketItem[]) {
  localStorage.setItem(GUEST_CART_KEY, JSON.stringify({ items, updatedAt: Date.now() }));
  window.dispatchEvent(new Event('ww:cart-updated'));
}
export function useCartCount() {
  const { user, loading } = useAccount(); const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    let active = true;
    async function refresh() {
      if (loading) return;
      if (user?.role === 'MEMBER') {
        try { const result = await ordersApi.cart({ quiet: true }); if (active) setCount(result.data.items.reduce((sum, item) => sum + item.quantity, 0)); }
        catch { if (active) setCount(null); }
      } else if (active) setCount(readGuestCart().reduce((sum, item) => sum + item.quantity, 0));
    }
    setCount(null); void refresh();
    window.addEventListener('storage', refresh); window.addEventListener('ww:cart-updated', refresh); window.addEventListener('focus', refresh);
    return () => { active = false; window.removeEventListener('storage', refresh); window.removeEventListener('ww:cart-updated', refresh); window.removeEventListener('focus', refresh); };
  }, [user?.id, user?.role, loading]);
  return count;
}
