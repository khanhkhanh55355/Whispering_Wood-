'use client';
import { useState } from 'react';
import { AppError } from '@/lib/api/client';
export function useAuthForm() {
  const [busy, setBusy] = useState(false); const [error, setError] = useState<AppError | null>(null); const [success, setSuccess] = useState('');
  const [retryAt, setRetryAt] = useState(0);
  async function run(action: () => Promise<void>) {
    if (busy || Date.now() < retryAt) return;
    setBusy(true); setError(null); setSuccess('');
    try { await action(); }
    catch (cause) {
      const failure = cause instanceof AppError ? cause : new AppError('UNKNOWN_ERROR', 'Chưa xử lý được yêu cầu. Vui lòng thử lại.');
      setError(failure); if (failure.retryAfter) setRetryAt(Date.now() + failure.retryAfter * 1000);
    } finally { setBusy(false); }
  }
  return { busy, error, success, setSuccess, clearError: () => setError(null), run };
}
export function validPassword(password: string) {
  return password.length >= 8 && /[A-Z]/.test(password) && /[a-z]/.test(password) && /[0-9]/.test(password) && new TextEncoder().encode(password).length <= 72;
}
export function safeNext(value: string | null) { return value?.startsWith('/') && !value.startsWith('//') && !/[\\\r\n]/.test(value) ? value : '/'; }
