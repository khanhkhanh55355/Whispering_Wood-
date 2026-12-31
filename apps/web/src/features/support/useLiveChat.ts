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
function readStoredChatToken(): string | null {
  try { return sessionStorage.getItem('ww-chat-token'); } catch { return null; }
}
export function useLiveChat(open: boolean, contextProductId?: string) {
  const { user, loading: accountLoading } = useAccount();
  const [session, setSession] = useState<LiveChatSession | null>(null); const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [error, setError] = useState<AppError | null>(null); const [busy, setBusy] = useState(false); const [hasOlder, setHasOlder] = useState(false);
  const [connectionVersion, setConnectionVersion] = useState(0);
  const retryAt = useRef(0); const generation = useRef(0); const sessionRef = useRef<LiveChatSession | null>(null);
  const connectPromise = useRef<Promise<LiveChatSession | null> | null>(null);
  const fail = useCallback((cause: unknown) => {
    const error = cause instanceof AppError ? cause : new AppError('NETWORK_ERROR', 'Không kết nối được. Vui lòng thử lại.');
    if (error.retryAfter) retryAt.current = Date.now() + error.retryAfter * 1000;
    setError(error);
  }, []);
  const connect = useCallback(async (newSession = false, guestContact?: string): Promise<LiveChatSession | null> => {
    if (connectPromise.current) return connectPromise.current;
    if (Date.now() < retryAt.current) return null;
    setBusy(true); setError(null); const epoch = generation.current;
    const task = (async (): Promise<LiveChatSession | null> => {
      try {
        const token = newSession ? null : readStoredChatToken();
        const payload = { contextProductId, ...(guestContact ? { guestContact } : {}) };
        const needsTurnstile = !user && !token;
        let result;
        try { result = await supportApi.session(payload, user ? null : token, needsTurnstile); }
        catch (cause) {
          if (cause instanceof AppError && cause.code === 'CHAT_SESSION_INVALID' && token) {
            try { sessionStorage.removeItem('ww-chat-token'); } catch { /* Ignore storage failures. */ }
            result = await supportApi.session(payload, null, !user);
          } else throw cause;
        }
        if (epoch !== generation.current) return null;
        sessionRef.current = result.data;
        setSession(result.data);
        if (!user && result.data.guestSessionToken) { try { sessionStorage.setItem('ww-chat-token', result.data.guestSessionToken); } catch { /* In-memory fallback. */ } }
        const response = await history(result.data.guestSessionToken);
        if (epoch === generation.current) { setMessages(response); setHasOlder(false); }
        return result.data;
      } catch (cause) {
        if (epoch === generation.current) fail(cause);
        return null;
      } finally {
        connectPromise.current = null;
        if (epoch === generation.current) setBusy(false); else setConnectionVersion(value => value + 1);
      }
    })();
    connectPromise.current = task;
    return task;
  }, [contextProductId, user, fail]);
  const ensureSession = useCallback(async (guestContact?: string): Promise<LiveChatSession | null> => {
    if (sessionRef.current && sessionRef.current.status !== 'CLOSED' && !guestContact) return sessionRef.current;
    return connect(false, guestContact);
  }, [connect]);
  useEffect(() => {
    generation.current++; sessionRef.current = null; setSession(null); setMessages([]); setError(null);
  }, [user?.id, contextProductId]);
  useEffect(() => {
    if (!open || accountLoading) return;
    // Eagerly restore member sessions, existing guest sessions, or explicit product-context chats;
    // fresh anonymous opens stay instant and create a session on first interaction.
    if (user || contextProductId || readStoredChatToken()) void connect();
  }, [open, accountLoading, user, contextProductId, connect, connectionVersion]);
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
    if (busy || Date.now() < retryAt.current) return false;
    if (attachments.length > 5 || attachments.length + messages.reduce((total, message) => total + (message.attachments?.length ?? 0), 0) > 15) {
      fail(new AppError('ATTACHMENT_LIMIT_REACHED', 'Số tệp vượt giới hạn cho phép.')); return false;
    }
    const active = await ensureSession();
    if (!active || active.status === 'CLOSED') return false;
    setBusy(true); setError(null); const epoch = generation.current;
    try {
      const result = await supportApi.sendLive({ body, attachments }, active.guestSessionToken);
      if (epoch !== generation.current) return false;
      setMessages(previous => previous.some(message => message.id === result.data.id) ? previous : [...previous, result.data]); return true;
    } catch (cause) {
      if (epoch === generation.current) {
        fail(cause);
        if (cause instanceof AppError && cause.code === 'CONVERSATION_CLOSED') {
          setSession(previous => {
            const next = previous ? { ...previous, status: 'CLOSED' as const } : previous;
            sessionRef.current = next;
            return next;
          });
        }
      }
      return false;
    } finally { if (epoch === generation.current) setBusy(false); }
  }
  return { session, messages, error, busy, connect, ensureSession, send, older, hasOlder, fail };
}
