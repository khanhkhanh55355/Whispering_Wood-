'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { LiveChatSession, SupportMessage } from '@/types/support.types';
import { supportApi } from '@/lib/api/support.api';
import { AppError } from '@/lib/api/client';
import { useAccount } from '@/features/account/AppProviders';
async function history(token?: string | null) {
  let page = (await supportApi.liveMessages(token)).data; let all = page;
  while (page.length === 100) { page = (await supportApi.liveMessages(token, { before: page[0].id })).data; all = [...page, ...all]; }
  return all;
}
export function useLiveChat(open: boolean, contextProductId?: string) {
  const { user, loading: accountLoading } = useAccount();
  const [session, setSession] = useState<LiveChatSession | null>(null); const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [error, setError] = useState<AppError | null>(null); const [busy, setBusy] = useState(false); const [hasOlder, setHasOlder] = useState(false);
  const [connectionVersion, setConnectionVersion] = useState(0);
  const retryAt = useRef(0); const generation = useRef(0); const locked = useRef(false);
  const fail = useCallback((cause: unknown) => {
    const error = cause instanceof AppError ? cause : new AppError('NETWORK_ERROR', 'Không kết nối được. Vui lòng thử lại.');
    if (error.retryAfter) retryAt.current = Date.now() + error.retryAfter * 1000;
    setError(error);
  }, []);
  const connect = useCallback(async (newSession = false, guestContact?: string) => {
    if (locked.current || Date.now() < retryAt.current) return;
    locked.current = true; setBusy(true); setError(null); const epoch = generation.current;
    try {
      let token: string | null = null;
      try { token = newSession ? null : sessionStorage.getItem('ww-chat-token'); } catch { /* Session still works without storage. */ }
      let result;
      try { result = await supportApi.session({ contextProductId, ...(guestContact ? { guestContact } : {}) }, user ? null : token); }
      catch (cause) {
        if (cause instanceof AppError && cause.code === 'CHAT_SESSION_INVALID' && token) result = await supportApi.session({ contextProductId, ...(guestContact ? { guestContact } : {}) });
        else throw cause;
      }
      if (epoch !== generation.current) return;
      setSession(result.data);
      if (!user && result.data.guestSessionToken) { try { sessionStorage.setItem('ww-chat-token', result.data.guestSessionToken); } catch { /* In-memory fallback. */ } }
      const response = await history(result.data.guestSessionToken);
      if (epoch === generation.current) { setMessages(response); setHasOlder(false); }
    } catch (cause) { if (epoch === generation.current) fail(cause); }
    finally { locked.current = false; if (epoch === generation.current) setBusy(false); else setConnectionVersion(value => value + 1); }
  }, [contextProductId, user, fail]);
  useEffect(() => {
    generation.current++; setSession(null); setMessages([]); setError(null);
  }, [user?.id, contextProductId]);
  useEffect(() => { if (open && !accountLoading) void connect(); }, [open, accountLoading, connect, connectionVersion]);
  useEffect(() => {
    if (!open || !session) return;
    let stopped = false; let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      if (!document.hidden && Date.now() >= retryAt.current) {
        try {
          const response = await history(session!.guestSessionToken);
          if (!stopped) setMessages(response);
        } catch (cause) { if (!stopped) fail(cause); }
      }
      if (!stopped) timer = setTimeout(poll, 4000);
    }
    timer = setTimeout(poll, 4000); return () => { stopped = true; clearTimeout(timer); };
  }, [open, session, fail]);
  async function older() {
    if (!session || !messages.length || busy) return;
    setBusy(true);
    try { const response = await supportApi.liveMessages(session.guestSessionToken, { before: messages[0].id }); setMessages(previous => [...response.data, ...previous]); setHasOlder(response.data.length === 100); }
    catch (cause) { fail(cause); } finally { setBusy(false); }
  }
  async function send(body: string, attachments: string[]) {
    if (!session || busy || Date.now() < retryAt.current) return false;
    if (attachments.length > 5 || attachments.length + messages.reduce((total, message) => total + (message.attachments?.length ?? 0), 0) > 15) {
      fail(new AppError('ATTACHMENT_LIMIT_REACHED', 'Số tệp vượt giới hạn cho phép.')); return false;
    }
    setBusy(true); setError(null); const epoch = generation.current;
    try {
      const result = await supportApi.sendLive({ body, attachments }, session.guestSessionToken);
      if (epoch !== generation.current) return false;
      setMessages(previous => previous.some(message => message.id === result.data.id) ? previous : [...previous, result.data]); return true;
    } catch (cause) {
      if (epoch === generation.current) { fail(cause); if (cause instanceof AppError && cause.code === 'CONVERSATION_CLOSED') setSession(previous => previous ? { ...previous, status: 'CLOSED' } : previous); }
      return false;
    } finally { if (epoch === generation.current) setBusy(false); }
  }
  return { session, messages, error, busy, connect, send, older, hasOlder, fail };
}
