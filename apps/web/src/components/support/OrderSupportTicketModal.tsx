'use client';
import { useEffect, useState } from 'react';
import type { OrderDetail } from '@/types/orders.types';
import type { SupportMessage } from '@/types/support.types';
import { useLocale } from '@/features/account/AppProviders';
import { useAttachments } from '@/features/support/useAttachments';
import { isTicketWindowOpen } from '@/features/support/ticketWindow';
import { supportApi } from '@/lib/api/support.api';
import { AppError } from '@/lib/api/client';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { SupportMessageBody } from './SupportMessageBody';
import { SupportAttachments } from './SupportAttachments';
import { formatDate } from '@/lib/format';
export function OrderSupportTicketModal({ open, onClose, order, messengerUrl }: { open: boolean; onClose: () => void; order: OrderDetail; messengerUrl?: string | null }) {
  const { t, locale, errorText } = useLocale(); const [ticket, setTicket] = useState<{ code: string; id: string; guestTicketToken?: string | null } | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]); const [busy, setBusy] = useState(false); const [error, setError] = useState<AppError | null>(null);
  const [expired, setExpired] = useState(false); const [historyLoaded, setHistoryLoaded] = useState(false); const attachments = useAttachments();
  const [now, setNow] = useState(Date.now());
  const guestContact = !order.userId && !order.guestOrderToken ? (order.customerEmail || order.customerPhone || undefined) : undefined;
  const tokens = { guestOrderToken: order.guestOrderToken, guestTicketToken: ticket?.guestTicketToken };
  const eligible = isTicketWindowOpen(order, now) && !expired;
  useEffect(() => { if (!open) return; const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, [open]);
  useEffect(() => {
    if (!open || !ticket) return;
    let stopped = false; let timer: ReturnType<typeof setTimeout>; let retryAt = 0;
    async function refresh() {
      if (Date.now() >= retryAt && !document.hidden) {
        try {
          // Read all pages so the attachment budget includes every customer/staff reply.
          let page = (await supportApi.ticketMessages(ticket!.code, undefined, tokens)).data; let all = page;
          while (page.length === 100) { page = (await supportApi.ticketMessages(ticket!.code, { before: page[0].id }, tokens)).data; all = [...page, ...all]; }
          if (!stopped) { setMessages(all); setHistoryLoaded(true); }
        } catch (cause) {
          if (!stopped && cause instanceof AppError) { setError(cause); retryAt = Date.now() + (cause.retryAfter ?? 4) * 1000; }
        }
      }
      if (!stopped) timer = setTimeout(refresh, 4000);
    }
    void refresh(); return () => { stopped = true; clearTimeout(timer); };
    // Only the stable ticket identity and tokens control the poll lifecycle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, ticket, order.guestOrderToken]);
  const committedUsed = messages.reduce((sum, message) => sum + (message.attachments?.length ?? 0), 0);
  const remaining = Math.max(0, 10 - committedUsed - attachments.files.length);
  const messageCap = Math.max(0, 10 - committedUsed);
  return <Modal open={open} onClose={() => { if (!busy && !attachments.uploading) onClose(); }} title={t('ticketTitle')} closeLabel={t('close')}>
    <p className="tabular-nums">{order.orderCode}</p>
    {!ticket && !eligible ? <div className="ww-stack"><p>{t('ticketExpired')}</p><div className="ww-actions">{messengerUrl && <a href={messengerUrl} className="ww-button" target="_blank" rel="noreferrer">{t('messenger')}</a>}<Button onClick={() => { onClose(); window.dispatchEvent(new Event('ww:open-chat')); }}>{t('support')}</Button></div></div> : <>
      {ticket && <><p role="status">{t('ticketCreated')} <span className="tabular-nums">{ticket.code}</span></p><div role="log" aria-live="polite">{messages.map(message => <article key={message.id} className="ww-message"><SupportMessageBody body={message.body} /><SupportAttachments attachments={message.attachments} label={t('attachment')} /><time dateTime={message.createdAt}>{formatDate(message.createdAt, locale, true)}</time></article>)}</div></>}
      {error && <p role="alert" className="ww-error">{errorText(error)}</p>}
      <form className="ww-stack" onSubmit={async event => {
        event.preventDefault(); if (busy || attachments.uploading) return; const element = event.currentTarget; const data = new FormData(element); setBusy(true); setError(null);
        try {
          const body = String(data.get('body')).trim();
          if (!body) throw new AppError('VALIDATION_ERROR', 'Vui lòng nhập nội dung tin nhắn.');
          if (!ticket) {
            const subject = String(data.get('subject')).trim();
            if (!subject) throw new AppError('VALIDATION_ERROR', 'Vui lòng nhập tiêu đề yêu cầu hỗ trợ.');
            const result = await supportApi.createTicket({ ...(guestContact ? { contact: guestContact } : {}), orderCode: order.orderCode, subject, body }, order.guestOrderToken);
            if (result.data.ticketCode) { setTicket({ code: result.data.ticketCode, id: result.data.id, guestTicketToken: result.data.guestTicketToken }); setHistoryLoaded(false); }
          } else {
            const result = await supportApi.sendTicket(ticket.code, { ...(guestContact ? { contact: guestContact } : {}), body, attachments: attachments.files.map(file => file.url) }, tokens);
            setMessages(previous => previous.some(message => message.id === result.data.id) ? previous : [...previous, result.data]); attachments.clear();
          }
          element.reset();
        } catch (cause) { if (cause instanceof AppError) { setError(cause); if (cause.code === 'TICKET_WINDOW_EXPIRED_24H') setExpired(true); } }
        finally { setBusy(false); }
      }}>
        {!ticket && <Input label={t('subject')} name="subject" maxLength={255} required />}
        <label>{t('message')}<textarea name="body" className="ww-input" rows={3} maxLength={5000} required /></label>
        {ticket && <><Input label={t('attachment')} type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" multiple disabled={!historyLoaded || busy || attachments.uploading || remaining === 0 || attachments.files.length >= 5} hint={`${t('ticketAttachments')} (${remaining}/10)`} onChange={event => { const input = event.currentTarget; void attachments.upload(input.files, { ...(guestContact ? { contact: guestContact } : {}), conversationId: ticket.id }, undefined, messageCap, tokens).catch(cause => { if (cause instanceof AppError) setError(cause); }).finally(() => { input.value = ''; }); }} />
          {attachments.files.map(file => <Button key={file.url} variant="secondary" onClick={() => attachments.remove(file.url)}>{t('removeFile')} · {file.name.slice(0, 12)}</Button>)}</>}
        <Button type="submit" state={busy || attachments.uploading ? 'loading' : 'default'}>{t(ticket ? 'send' : 'createTicket')}</Button>
      </form>
    </>}
  </Modal>;
}
