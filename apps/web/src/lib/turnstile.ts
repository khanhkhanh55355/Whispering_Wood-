export interface TurnstileRequest {
  action: string;
  resolve: (token: string) => void;
  reject: (error: Error) => void;
}
export async function requestTurnstile(action: string): Promise<string | undefined> {
  if (!process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || typeof window === 'undefined') return;
  return new Promise<string>((resolve, reject) => {
    window.dispatchEvent(new CustomEvent<TurnstileRequest>('ww:turnstile', { detail: { action, resolve, reject } }));
  });
}
