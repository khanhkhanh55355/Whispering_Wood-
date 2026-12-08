'use client';
import Link from 'next/link';
import Script from 'next/script';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { authApi } from '@/lib/api/auth.api';
import { AppError } from '@/lib/api/client';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { useLocale, useAccount } from './AppProviders';
import { useAuthForm, validPassword, safeNext } from './useAuthForm';
type GoogleApi = { accounts: { id: { initialize: (options: { client_id: string; callback: (response: { credential: string }) => void }) => void; renderButton: (element: HTMLElement, options: { theme: string; size: string; width: number }) => void } } };
declare global { interface Window { google?: GoogleApi } }
function GoogleSignIn() {
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID; const ref = useRef<HTMLDivElement>(null);
  const { acceptSession } = useAccount(); const { t } = useLocale(); const router = useRouter(); const form = useAuthForm();
  const [ready, setReady] = useState(false); const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!ready || !clientId || !ref.current || !window.google) return;
    window.google.accounts.id.initialize({ client_id: clientId, callback: response => { void form.run(async () => {
      const result = await authApi.google({ idToken: response.credential }); acceptSession(result.data);
      router.replace(safeNext(new URLSearchParams(window.location.search).get('next')));
    }); } });
    window.google.accounts.id.renderButton(ref.current, { theme: 'outline', size: 'large', width: 240 });
    // Google owns the button lifecycle; callback reads the current session provider.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, clientId]);
  if (!clientId) return null;
  return <div><Script src="https://accounts.google.com/gsi/client" onReady={() => setReady(true)} onError={() => setFailed(true)} /><div ref={ref} />{failed && <p className="ww-error">{t('googleError')}</p>}{form.error && <p role="alert" className="ww-error">{form.error.message}</p>}</div>;
}
export function AuthForm({ mode }: { mode: 'login' | 'register' | 'forgot' }) {
  const { t, locale } = useLocale(); const { acceptSession } = useAccount(); const router = useRouter(); const form = useAuthForm();
  const [tokens, setTokens] = useState({ verify: '', reset: '' });
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setTokens({ verify: params.get('verifyToken') ?? '', reset: params.get('resetToken') ?? '' });
    if (params.has('verifyToken') || params.has('resetToken')) {
      params.delete('verifyToken'); params.delete('resetToken');
      window.history.replaceState(null, '', `${window.location.pathname}${params.size ? `?${params}` : ''}`);
    }
  }, []);
  const title = mode === 'login' ? 'login' : mode === 'register' ? 'register' : tokens.reset ? 'resetTitle' : 'forgotTitle';
  return <main id="main-content" className="ww-auth"><div><h1>{t(title)}</h1><p className="ww-muted">{t('authIntro')}</p></div><section className="ww-auth-panel ww-stack">
    {mode === 'login' && tokens.verify && <div className="ww-stack"><p>{t('verifyPrompt')}</p><Button state={form.busy ? 'loading' : 'default'} onClick={() => { void form.run(async () => { await authApi.verifyEmail({ token: tokens.verify }); setTokens(value => ({ ...value, verify: '' })); form.setSuccess(t('verified')); }); }}>{t('verifyAction')}</Button></div>}
    {form.error && <div role="alert" className="ww-error"><p>{form.error.message}</p>{form.error.details?.map((detail, i) => <p key={i}>{detail.field}: {detail.issue}</p>)}</div>}
    {form.success && <p role="status" className="ww-success">{form.success}</p>}
    <form className="ww-stack" onSubmit={event => {
      event.preventDefault(); const data = new FormData(event.currentTarget);
      const email = String(data.get('email') ?? '').trim().toLowerCase(); const password = String(data.get('password') ?? '');
      void form.run(async () => {
        if ((mode === 'register' || tokens.reset) && !validPassword(password)) throw new AppError('VALIDATION_ERROR', t('passwordInvalid'));
        if (mode === 'login') {
          const result = await authApi.login({ email, password }); acceptSession(result.data);
          router.replace(result.data.user.mustChangePassword ? '/dang-nhap?changePassword=1' : result.data.user.role !== 'MEMBER' ? '/admin' : safeNext(new URLSearchParams(window.location.search).get('next')));
        } else if (mode === 'register') {
          await authApi.register({ email, password, fullName: String(data.get('fullName')).trim(), preferredLocale: locale,
            ...(data.get('phone') ? { phone: String(data.get('phone')) } : {}), ...(data.get('birthday') ? { birthday: String(data.get('birthday')) } : {}) });
          form.setSuccess(t('registered'));
        } else if (tokens.reset) { await authApi.resetPassword({ token: tokens.reset, password }); setTokens({ verify: '', reset: '' }); form.setSuccess(t('resetDone')); }
        else { await authApi.forgotPassword({ email }); form.setSuccess(t('resetSent')); }
      });
    }}>
      {mode === 'register' && <Input label={t('fullName')} name="fullName" autoComplete="name" required maxLength={255} />}
      {!tokens.reset && <Input label={t('email')} name="email" type="email" autoComplete="email" required maxLength={254} />}
      {(mode !== 'forgot' || tokens.reset) && <Input label={t('password')} name="password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required maxLength={72} hint={mode !== 'login' ? t('passwordHint') : undefined} />}
      {mode === 'register' && <><Input label={t('phone')} name="phone" type="tel" autoComplete="tel" pattern="0[35789][0-9]{8}" /><Input label={t('birthday')} name="birthday" type="date" max={new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())} /></>}
      <Button type="submit" state={form.busy ? 'loading' : form.error ? 'error' : form.success ? 'success' : 'default'}>{t(mode === 'forgot' ? tokens.reset ? 'reset' : 'sendReset' : mode)}</Button>
    </form>
    {mode !== 'forgot' && <GoogleSignIn />}
    <div className="ww-actions"><Link href={mode === 'login' ? '/dang-ky' : '/dang-nhap'}>{t(mode === 'login' ? 'register' : 'login')}</Link>{mode === 'login' && <Link href="/quen-mat-khau">{t('forgot')}</Link>}</div>
    <ChangePasswordForm />
  </section></main>;
}
function ChangePasswordForm() {
  const { user, acceptSession } = useAccount(); const { t } = useLocale(); const form = useAuthForm(); const router = useRouter();
  if (!user?.mustChangePassword) return null;
  return <form className="ww-stack" onSubmit={event => { event.preventDefault(); const data = new FormData(event.currentTarget); void form.run(async () => {
    const password = String(data.get('newPassword')); if (!validPassword(password)) throw new AppError('VALIDATION_ERROR', t('passwordInvalid'));
    const session = (await authApi.changePassword({ currentPassword: String(data.get('currentPassword')), password })).data;
    acceptSession(session); router.replace(session.user.role === 'MEMBER' ? '/tai-khoan' : '/admin');
  }); }}><p>{t('changeRequired')}</p><Input label={t('currentPassword')} name="currentPassword" type="password" autoComplete="current-password" required /><Input label={t('resetTitle')} name="newPassword" type="password" autoComplete="new-password" required hint={t('passwordHint')} />{form.error && <p role="alert" className="ww-error">{form.error.message}</p>}<Button type="submit" state={form.busy ? 'loading' : 'default'}>{t('changePassword')}</Button></form>;
}
