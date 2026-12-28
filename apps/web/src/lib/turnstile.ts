export interface TurnstileRequest {
  action: string;
  resolve: (token: string) => void;
  reject: (error: Error) => void;
}

let runtimeSiteKey: string | undefined;

export function setRuntimeTurnstileSiteKey(siteKey?: string | null) {
  const trimmed = siteKey?.trim();
  runtimeSiteKey = trimmed ? trimmed : undefined;
}

export function getTurnstileSiteKey(): string | undefined {
  return runtimeSiteKey || process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || undefined;
}

export async function requestTurnstile(action: string): Promise<string | undefined> {
  if (!getTurnstileSiteKey() || typeof window === 'undefined') return;
  return new Promise<string>((resolve, reject) => {
    window.dispatchEvent(new CustomEvent<TurnstileRequest>('ww:turnstile', { detail: { action, resolve, reject } }));
  });
}
