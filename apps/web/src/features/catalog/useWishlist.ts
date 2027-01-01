'use client';
import { useCallback, useEffect, useState } from 'react';
import { useAccount, useLocale } from '@/features/account/AppProviders';
import { authApi } from '@/lib/api/auth.api';
import { emitToast } from '@/lib/toast';

const WISHLIST_EVENT = 'ww:wishlist-updated';
let cachedUserId: string | null = null;
let cachedIds = new Set<string>();
let inflight: Promise<Set<string>> | null = null;

async function loadIds(userId: string) {
  if (cachedUserId === userId && !inflight) return cachedIds;
  if (!inflight || cachedUserId !== userId) {
    cachedUserId = userId;
    inflight = authApi
      .wishlist('vi', { quiet: true })
      .then(res => {
        cachedIds = new Set(res.data.map(p => p.id));
        return cachedIds;
      })
      .catch(() => cachedIds)
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

export function useWishlist() {
  const { user } = useAccount();
  const { t } = useLocale();
  const memberId = user?.role === 'MEMBER' ? user.id : null;
  const [ids, setIds] = useState<Set<string>>(() => (memberId && cachedUserId === memberId ? new Set(cachedIds) : new Set()));
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!memberId) {
      cachedUserId = null;
      cachedIds = new Set();
      setIds(new Set());
      return;
    }
    let active = true;
    void loadIds(memberId).then(next => {
      if (active) setIds(new Set(next));
    });
    const sync = () => setIds(new Set(cachedIds));
    window.addEventListener(WISHLIST_EVENT, sync);
    return () => {
      active = false;
      window.removeEventListener(WISHLIST_EVENT, sync);
    };
  }, [memberId]);

  const toggle = useCallback(
    async (productId: string) => {
      if (!memberId) {
        emitToast({ message: t('wishlistLoginHint'), tone: 'gold', actionLabel: t('login'), actionHref: '/dang-nhap' });
        return;
      }
      setBusyId(productId);
      const saved = cachedIds.has(productId);
      try {
        if (saved) {
          await authApi.removeWishlist(productId);
          cachedIds.delete(productId);
          emitToast({ message: t('wishlistRemoved'), tone: 'celestial', durationMs: 2400 });
        } else {
          await authApi.addWishlist(productId);
          cachedIds.add(productId);
          emitToast({ message: t('wishlistSaved'), tone: 'gold', actionLabel: t('wishlist'), actionHref: '/tai-khoan/yeu-thich' });
        }
        window.dispatchEvent(new Event(WISHLIST_EVENT));
      } finally {
        setBusyId(null);
      }
    },
    [memberId, t],
  );

  return { ids, busyId, isSaved: (productId: string) => ids.has(productId), toggle };
}
