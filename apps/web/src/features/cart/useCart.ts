'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAccount } from '@/features/account/AppProviders';
import { ordersApi } from '@/lib/api/orders.api';
import { AppError } from '@/lib/api/client';
import type { BasketItem, CloudCart } from '@/types/orders.types';
import { readGuestCart, writeGuestCart } from './useCartCount';
export const basketKey = (item: BasketItem) => item.variantId ? `v:${item.variantId}` : `c:${item.comboId}`;
function cloudItems(cart: CloudCart): BasketItem[] { return cart.items.map(item => item.variantId ? { variantId: item.variantId, quantity: item.quantity } : { comboId: item.comboId!, quantity: item.quantity }); }
export function mergeBasket(items: BasketItem[], added: BasketItem): BasketItem[] {
  const exists = items.some(item => basketKey(item) === basketKey(added));
  const next = exists ? items.map(item => basketKey(item) === basketKey(added) ? { ...item, quantity: item.quantity + added.quantity } : item) : [...items, added];
  if (next.length > 100 || next.some(item => !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 1000)) throw new AppError('VALIDATION_ERROR', 'Giỏ hàng tối đa 100 mục, mỗi mục từ 1 đến 1.000 sản phẩm.');
  return next;
}
export function useCart() {
  const { user, loading: authLoading } = useAccount(); const member = user?.role === 'MEMBER';
  const [items, setItems] = useState<BasketItem[]>([]); const [ready, setReady] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState<Error | null>(null);
  const [guestCount, setGuestCount] = useState(0);
  const revision = useRef(0); const lock = useRef(false);
  const refresh = useCallback(async () => {
    if (authLoading) return;
    setGuestCount(readGuestCart().length);
    const current = ++revision.current;
    try { const next = member ? cloudItems((await ordersApi.cart()).data) : readGuestCart(); if (current === revision.current) { setItems(next); setError(null); setReady(true); } }
    catch (cause) { if (current === revision.current) { setError(cause as Error); setReady(false); } }
  }, [member, authLoading]);
  useEffect(() => {
    setReady(false); setItems([]); void refresh();
    const sync = () => { if (!lock.current) void refresh(); };
    const invalidate = () => { revision.current++; };
    window.addEventListener('storage', sync); window.addEventListener('ww:cart-updated', sync);
    return () => { invalidate(); window.removeEventListener('storage', sync); window.removeEventListener('ww:cart-updated', sync); };
  }, [refresh, user?.id]);
  async function mutate(action: () => Promise<BasketItem[]>) {
    if (!ready || lock.current) throw new AppError('CART_BUSY', 'Vui lòng đợi giỏ hàng tải xong.');
    lock.current = true; setBusy(true); setError(null); revision.current++;
    const current = revision.current;
    try { const next = await action(); if (current === revision.current) setItems(next); }
    catch (cause) { setError(cause as Error); throw cause; }
    finally { lock.current = false; setBusy(false); }
  }
  const save = (next: BasketItem[]) => mutate(async () => { if (member) return cloudItems((await ordersApi.saveCart({ items: next })).data); writeGuestCart(next); return next; });
  const edit = (item: BasketItem, quantity?: number) => mutate(async () => {
    if (member) {
      const latest = (await ordersApi.cart()).data;
      const row = latest.items.find(row => item.variantId ? row.variantId === item.variantId : row.comboId === item.comboId);
      if (!row) return cloudItems(latest);
      return cloudItems((quantity === undefined ? await ordersApi.deleteCart({ id: row.id }) : await ordersApi.updateCart({ id: row.id, quantity })).data);
    }
    const next = quantity === undefined ? items.filter(row => basketKey(row) !== basketKey(item)) : items.map(row => basketKey(row) === basketKey(item) ? { ...row, quantity } : row);
    writeGuestCart(next); return next;
  });
  const importGuest = () => mutate(async () => {
    if (!member) return items;
    const latest = cloudItems((await ordersApi.cart()).data);
    const merged = readGuestCart().reduce((all, item) => mergeBasket(all, item), latest);
    const saved = cloudItems((await ordersApi.saveCart({ items: merged })).data);
    writeGuestCart([]); setGuestCount(0); return saved;
  });
  return { items, ready, busy, error, refresh, save, edit, guestCount, importGuest, add: (item: BasketItem) => mutate(async () => { const latest = member ? cloudItems((await ordersApi.cart()).data) : readGuestCart(); const next = mergeBasket(latest, item); if (member) return cloudItems((await ordersApi.saveCart({ items: next })).data); writeGuestCart(next); return next; }), clear: () => save([]) };
}
