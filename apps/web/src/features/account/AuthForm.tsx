'use client';
import Link from 'next/link';
import Script from 'next/script';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { MailCheck } from 'lucide-react';
import { authApi } from '@/lib/api/auth.api';
import { AppError } from '@/lib/api/client';
import { Input } from '@/components/ui/Input';
import { Honeypot } from "@/components/ui/Honeypot";
import { Button } from '@/components/ui/Button';
import { useLocale, useAccount, useGoogleClientId } from './AppProviders';
import { useAuthForm, validPassword, safeNext } from './useAuthForm';
import { MIN_BIRTHDAY, PHONE_PATTERN, failValidation, isValidPhone, optionalTrimmed, requireTrimmed, todayVn } from '@/lib/validation';
type GoogleApi = {
  accounts: {
    id: {
      initialize: (options: { client_id: string; callback: (response: { credential: string }) => void }) => void;
      renderButton: (
        element: HTMLElement,
        options: {
          theme: 'outline' | 'filled_black';
          size: 'large';
          width: number;
          shape?: 'rectangular' | 'pill' | 'circle' | 'square';
          logo_alignment?: 'left' | 'center';
          text?: 'signin_with' | 'signup_with' | 'continue_with';
          locale?: string;
        },
      ) => void;
    };
  };
};
declare global { interface Window { google?: GoogleApi } }
let initializedGoogleClientId: string | null = null;
let activeGoogleCredentialHandler: ((credential: string) => void) | null = null;
export function GoogleSignIn({
  onCredential,
  showDivider = false,
  buttonText = 'signin_with',
}: {
  onCredential?: (credential: string) => Promise<void>;
  showDivider?: boolean;
  buttonText?: 'signin_with' | 'signup_with' | 'continue_with';
} = {}) {
  const runtimeClientId = useGoogleClientId();
  const clientId = runtimeClientId || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() || undefined;
  const ref = useRef<HTMLDivElement>(null);
  const { acceptSession } = useAccount();
  const { t, locale, errorText } = useLocale();
  const router = useRouter();
  const form = useAuthForm();
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [slotWidth, setSlotWidth] = useState<number>(0);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.google?.accounts?.id) setReady(true);
    const root = document.documentElement;
    const syncTheme = () => setTheme(root.getAttribute('data-theme') === 'light' ? 'light' : 'dark');
    syncTheme();
    const observer = new MutationObserver(syncTheme);
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const next = Math.max(200, Math.min(400, Math.floor(el.clientWidth || 320)));
      setSlotWidth((prev) => (Math.abs(prev - next) >= 4 ? next : prev));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [clientId]);

  useEffect(() => {
    const handler = (credential: string) => {
      void form.run(async () => {
        if (onCredential) { await onCredential(credential); return; }
        const result = await authApi.google({ idToken: credential });
        acceptSession(result.data);
        router.replace(safeNext(new URLSearchParams(window.location.search).get('next')));
      });
    };
    activeGoogleCredentialHandler = handler;
    return () => {
      if (activeGoogleCredentialHandler === handler) activeGoogleCredentialHandler = null;
    };
  });

  useEffect(() => {
    if (!ready || !clientId || !ref.current || !window.google?.accounts?.id) return;
    ref.current.innerHTML = '';
    const width = slotWidth || Math.max(200, Math.min(400, Math.floor(ref.current.clientWidth || 320)));
    if (initializedGoogleClientId !== clientId) {
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: response => {
          activeGoogleCredentialHandler?.(response.credential);
        },
      });
      initializedGoogleClientId = clientId;
    }
    window.google.accounts.id.renderButton(ref.current, {
      theme: theme === 'dark' ? 'filled_black' : 'outline',
      size: 'large',
      shape: 'rectangular',
      logo_alignment: 'center',
      width,
      text: buttonText,
      locale,
    });
  }, [ready, clientId, theme, locale, buttonText, slotWidth]);

  if (!clientId) return null;
  return (
    <div className="ww-google-wrap">
      {showDivider && <div className="ww-auth-divider" role="separator"><span>{t('authOr')}</span></div>}
      <Script src="https://accounts.google.com/gsi/client" onReady={() => setReady(true)} onError={() => setFailed(true)} />
      <div ref={ref} className="ww-google-btn-slot" />
      {failed && <p className="ww-error">{t('googleError')}</p>}
      {form.error && <p role="alert" className="ww-error">{errorText(form.error)}</p>}
    </div>
  );
}
export function AuthForm({ mode }: { mode: 'login' | 'register' | 'forgot' }) {
  const { t, locale, errorText } = useLocale(); const { acceptSession } = useAccount(); const router = useRouter(); const form = useAuthForm();
  const [tokens, setTokens] = useState({ verify: '', reset: '' });
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setTokens({ verify: params.get('verifyToken') ?? '', reset: params.get('resetToken') ?? '' });
    if (params.has('verifyToken') || params.has('resetToken')) {
      params.delete('verifyToken'); params.delete('resetToken');
      window.history.replaceState(null, '', `${window.location.pathname}${params.size ? `?${params}` : ''}`);
    }
  }, []);
  const isVerifyMode = mode === 'login' && Boolean(tokens.verify);
  const title = isVerifyMode
    ? 'verifyAction'
    : mode === 'login'
      ? 'login'
      : mode === 'register'
        ? 'register'
        : tokens.reset
          ? 'resetTitle'
          : 'forgotTitle';
  const intro = isVerifyMode ? 'verifyIntro' : 'authIntro';
  return <main id="main-content" className="ww-auth"><div><h1>{t(title)}</h1><p className="ww-muted">{t(intro)}</p></div><section className="ww-auth-panel ww-stack">
    {isVerifyMode ? (
      <div className="ww-verify-card ww-stack">
        <div className="ww-verify-badge" aria-hidden="true">
          <MailCheck size={22} strokeWidth={1.6} />
        </div>
        <p className="ww-verify-lead">{t('verifyPrompt')}</p>
        {form.error && <div role="alert" className="ww-error"><p>{errorText(form.error)}</p></div>}
        <Button
          state={form.busy ? 'loading' : form.error ? 'error' : 'default'}
          onClick={() => {
            void form.run(async () => {
              await authApi.verifyEmail({ token: tokens.verify });
              setTokens(value => ({ ...value, verify: '' }));
              form.setSuccess(t('verified'));
            });
          }}
        >
          {t('verifyAction')}
        </Button>
        <div className="ww-actions">
          <button
            type="button"
            className="ww-auth-text-link"
            onClick={() => setTokens(value => ({ ...value, verify: '' }))}
          >
            {t('backToLogin')}
          </button>
        </div>
      </div>
    ) : (
      <>
        {form.error && <div role="alert" className="ww-error"><p>{errorText(form.error)}</p></div>}
        {form.success && <p role="status" className="ww-success">{form.success}</p>}
        <form className="ww-stack" onSubmit={event => {
          event.preventDefault(); const data = new FormData(event.currentTarget); if (data.get("website")) return;
          const email = String(data.get('email') ?? '').trim().toLowerCase(); const password = String(data.get('password') ?? '');
          void form.run(async () => {
            if ((mode === 'register' || tokens.reset) && !validPassword(password)) throw new AppError('VALIDATION_ERROR', t('passwordInvalid'));
            if (mode === 'login') {
              const result = await authApi.login({ email, password }); acceptSession(result.data);
              router.replace(result.data.user.mustChangePassword ? '/dang-nhap?changePassword=1' : safeNext(new URLSearchParams(window.location.search).get('next')));
            } else if (mode === 'register') {
              const fullName = requireTrimmed(data.get('fullName'), 'Vui lòng nhập họ và tên.', 255);
              const phone = optionalTrimmed(data.get('phone'));
              if (phone && !isValidPhone(phone)) failValidation('Số điện thoại VN phải gồm 10 số (03/05/07/08/09).');
              const birthday = optionalTrimmed(data.get('birthday'));
              if (birthday && (birthday < MIN_BIRTHDAY || birthday > todayVn())) failValidation('Ngày sinh không hợp lệ.');
              await authApi.register({ email, password, fullName, preferredLocale: locale,
                ...(phone ? { phone } : {}), ...(birthday ? { birthday } : {}) });
              form.setSuccess(t('registered'));
            } else if (tokens.reset) { await authApi.resetPassword({ token: tokens.reset, password }); setTokens({ verify: '', reset: '' }); form.setSuccess(t('resetDone')); }
            else { await authApi.forgotPassword({ email }); form.setSuccess(t('resetSent')); }
          });
        }}>
          <Honeypot />
          {mode === 'register' && <Input label={t('fullName')} name="fullName" autoComplete="name" required maxLength={255} />}
          {!tokens.reset && <Input label={t('email')} name="email" type="email" autoComplete="email" required maxLength={254} />}
          {(mode !== 'forgot' || tokens.reset) && <Input label={t('password')} name="password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required maxLength={72} hint={mode !== 'login' ? t('passwordHint') : undefined} />}
          {mode === 'register' && <><Input label={t('phone')} name="phone" type="tel" autoComplete="tel" pattern={PHONE_PATTERN} maxLength={10} /><Input label={t('birthday')} name="birthday" type="date" min={MIN_BIRTHDAY} max={todayVn()} /></>}
          <Button type="submit" state={form.busy ? 'loading' : form.error ? 'error' : form.success ? 'success' : 'default'}>{t(mode === 'forgot' ? tokens.reset ? 'reset' : 'sendReset' : mode)}</Button>
        </form>
        {mode !== 'forgot' && <GoogleSignIn showDivider buttonText={mode === 'register' ? 'signup_with' : 'signin_with'} />}
        <div className="ww-actions"><Link href={mode === 'login' ? '/dang-ky' : '/dang-nhap'}>{t(mode === 'login' ? 'register' : 'login')}</Link>{mode === 'login' && <Link href="/quen-mat-khau">{t('forgot')}</Link>}</div>
        <ChangePasswordForm />
      </>
    )}
  </section></main>;
}
function ChangePasswordForm() {
  const { user, acceptSession } = useAccount(); const { t, errorText } = useLocale(); const form = useAuthForm(); const router = useRouter();
  if (!user?.mustChangePassword || user.role !== 'MEMBER') return null;
  return <form className="ww-stack" onSubmit={event => { event.preventDefault(); const data = new FormData(event.currentTarget); void form.run(async () => {
    const password = String(data.get('newPassword')); if (!validPassword(password)) throw new AppError('VALIDATION_ERROR', t('passwordInvalid'));
    const session = (await authApi.changePassword({ currentPassword: String(data.get('currentPassword')), password })).data;
    acceptSession(session); router.replace('/');
  }); }}><p>{t('changeRequired')}</p><Input label={t('currentPassword')} name="currentPassword" type="password" autoComplete="current-password" required maxLength={72} /><Input label={t('resetTitle')} name="newPassword" type="password" autoComplete="new-password" required maxLength={72} hint={t('passwordHint')} />{form.error && <p role="alert" className="ww-error">{errorText(form.error)}</p>}<Button type="submit" state={form.busy ? 'loading' : 'default'}>{t('changePassword')}</Button></form>;
}
