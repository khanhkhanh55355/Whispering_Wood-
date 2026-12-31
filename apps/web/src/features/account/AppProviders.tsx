'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { UserProfile, AuthSession } from '@/types/auth.types';
import type { Locale } from '@/types/common.types';
import { authApi } from '@/lib/api/auth.api';
import { AppError } from '@/lib/api/client';
import { resolveLocale, translate, valueLabel, errorText, type MessageKey } from '@/lib/i18n';
const LocaleContext = createContext({ locale: 'vi' as Locale, setLocale: (_locale: Locale) => {}, t: (key: MessageKey): string => translate('vi', key), label: (value: string, fallback?: MessageKey): string => valueLabel('vi', value, fallback), errorText: (error: Error | null | undefined): string => errorText('vi', error) });
const AuthContext = createContext({ user: null as UserProfile | null, loading: true, acceptSession: (_session: AuthSession) => {}, logout: async () => {}, refresh: async () => {} });
const GoogleClientIdContext = createContext<string | undefined>(undefined);
export const useLocale = () => useContext(LocaleContext);
export const useAccount = () => useContext(AuthContext);
export const useGoogleClientId = () => useContext(GoogleClientIdContext);
export function AppProviders({ children, googleClientId }: { children: ReactNode; googleClientId?: string }) {
  const [locale, updateLocale] = useState<Locale>('vi');
  const [user, setUser] = useState<UserProfile | null>(null); const [loading, setLoading] = useState(true);
  const revision = useRef(0);
  const setLocale = useCallback((value: Locale) => {
    updateLocale(value); document.documentElement.lang = value;
    document.cookie = `ww-locale=${value}; Path=/; Max-Age=31536000; SameSite=Lax`;
  }, []);
  const refresh = useCallback(async () => {
    const current = ++revision.current;
    try { const result = await authApi.session(true); if (current === revision.current) setUser(result.data ?? null); }
    catch (error) {
      if (current === revision.current && error instanceof AppError && (error.status === 401 || error.code === 'ACCOUNT_SUSPENDED')) setUser(null);
    } finally { setLoading(false); }
  }, []);
  useEffect(() => {
    const cookie = document.cookie.split('; ').find(value => value.startsWith('ww-locale='))?.split('=')[1];
    setLocale(resolveLocale(cookie));
    void refresh();
    const invalidate = (event: Event) => { const error = (event as CustomEvent<AppError>).detail; if (error.status === 401 || error.code === 'ACCOUNT_SUSPENDED') { revision.current++; setUser(null); } };
    const focus = () => { void refresh(); };
    window.addEventListener('ww:api-error', invalidate); window.addEventListener('focus', focus);
    return () => { window.removeEventListener('ww:api-error', invalidate); window.removeEventListener('focus', focus); };
  }, [refresh, setLocale]);
  return <GoogleClientIdContext.Provider value={googleClientId}><LocaleContext.Provider value={{ locale, setLocale, t: key => translate(locale, key), label: (value, fallback) => valueLabel(locale, value, fallback), errorText: error => errorText(locale, error) }}>
    <AuthContext.Provider value={{ user, loading, refresh, acceptSession: session => { revision.current++; setUser(session.user); setLoading(false); setLocale(session.user.preferredLocale); }, logout: async () => { await authApi.logout(); revision.current++; setUser(null); } }}>{children}</AuthContext.Provider>
  </LocaleContext.Provider></GoogleClientIdContext.Provider>;
}
