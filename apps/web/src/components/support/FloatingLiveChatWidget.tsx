'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { MessageCircle, X } from 'lucide-react';
import { useAccount, useLocale } from '@/features/account/AppProviders';
import { useLiveChat } from '@/features/support/useLiveChat';
import { useAttachments } from '@/features/support/useAttachments';
import { formatDate } from '@/lib/format';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import Link from 'next/link';
export function FloatingLiveChatWidget({ messengerUrl }: { messengerUrl?: string | null }) {
  const { t, locale, errorText } = useLocale(); const { user } = useAccount(); const [open, setOpen] = useState(false); const [context, setContext] = useState<string>(); const [body, setBody] = useState('');
  const [productPreview, setProductPreview] = useState<{ title: string; slug: string } | null>(null);
  const chat = useLiveChat(open, context); const attachments = useAttachments(); const panel = useRef<HTMLElement>(null); const trigger = useRef<HTMLButtonElement>(null); const id = useId();
  const remaining = Math.max(0, 5 - chat.messages.reduce((total, message) => total + (message.attachments?.length ?? 0), 0));
  useEffect(() => { attachments.clear(); setBody('');
    // Attachment URLs belong to the current identity and product conversation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, context]);
  useEffect(() => {
    const show = (event: Event) => { const detail = (event as CustomEvent<{ productId?: string; productTitle?: string; productSlug?: string }>).detail; setContext(detail?.productId); setProductPreview(detail?.productTitle && detail?.productSlug ? { title: detail.productTitle, slug: detail.productSlug } : null); setOpen(true); };
    window.addEventListener('ww:open-chat', show); return () => window.removeEventListener('ww:open-chat', show);
  }, []);
  useEffect(() => { if (open) panel.current?.focus(); }, [open]);
  const close = () => { setOpen(false); trigger.current?.focus(); };
  return <div className="ww-chat">{open ? <section ref={panel} tabIndex={-1} role="region" aria-label={t('support')} id={id} className="ww-chat-panel" onKeyDown={event => { if (event.key === 'Escape') close(); }}>
    <div className="ww-chat-header"><div className="flex items-center justify-between gap-2"><h2 className="text-2xl">{t('support')}</h2><Button onClick={close} variant="secondary" aria-label={t('close')}><X size={18} /></Button></div><p className="ww-muted text-sm">{t('chatIntro')}</p>{context && <div className="ww-message"><p>{t('productContext')}</p>{productPreview && <Link href={`/san-pham/${encodeURIComponent(productPreview.slug)}`}>{productPreview.title} ↗</Link>}</div>}{messengerUrl && <a className="ww-button mt-2" data-variant="secondary" href={messengerUrl} target="_blank" rel="noreferrer">{t('messenger')}</a>}</div>
    <div className="ww-chat-messages" role="log" aria-live="polite" aria-relevant="additions text">
      {chat.hasOlder && <Button variant="secondary" onClick={() => { void chat.older(); }} disabled={chat.busy}>{t('older')}</Button>}
      {!chat.messages.length && <p className="ww-muted">{t('emptyChat')}</p>}
      {chat.messages.map(message => <article key={message.id} className="ww-message" data-sender={message.senderType}><p>{message.body}</p>{message.attachments?.map((url, index) => <a key={url} href={url} target="_blank" rel="noreferrer">{t('attachment')} {index + 1}</a>)}<time className="tabular-nums" dateTime={message.createdAt}>{formatDate(message.createdAt, locale, true)}</time></article>)}
    </div>
    <div className="ww-chat-composer ww-stack">
      {chat.error && <div role="alert" className="ww-error"><p>{errorText(chat.error)}</p><Button variant="secondary" disabled={chat.busy} onClick={() => { void chat.connect(); }}>{t('retry')}</Button></div>}
      {chat.session?.status === 'CLOSED' ? <><p>{t('closedChat')}</p><Button onClick={() => { attachments.clear(); void chat.connect(true); }}>{t('newChat')}</Button></> : <form className="ww-stack" onSubmit={async event => { event.preventDefault(); if (await chat.send(body, attachments.files.map(file => file.url))) { setBody(''); attachments.clear(); } }}>
        <label>{t('message')}<textarea className="ww-input" value={body} onChange={event => setBody(event.target.value)} required maxLength={5000} rows={2} disabled={!chat.session} /></label>
        <Input label={t('attachment')} type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" multiple disabled={!chat.session || chat.busy || attachments.uploading || remaining === 0} hint={`${t('attachmentHint')} (${remaining}/5)`} onChange={event => { const input = event.currentTarget; void attachments.upload(input.files, { conversationId: chat.session?.conversationId }, chat.session?.guestSessionToken, remaining).catch(chat.fail).finally(() => { input.value = ''; }); }} />
        {attachments.files.map(file => <Button key={file.url} variant="secondary" onClick={() => attachments.remove(file.url)}>{t('removeFile')} · {file.name.slice(0, 12)}</Button>)}
        <Button type="submit" disabled={!chat.session || attachments.uploading} state={chat.busy || attachments.uploading ? 'loading' : 'default'}>{t('send')}</Button>
      </form>}
      {!user && chat.session && <form className="flex items-end gap-2" onSubmit={event => { event.preventDefault(); const email = String(new FormData(event.currentTarget).get('contact')); void chat.connect(false, email); }}><Input label={t('contact')} name="contact" type="email" maxLength={254} required /><Button type="submit" disabled={chat.busy} aria-label={t('saveContact')}>✓</Button></form>}
    </div>
  </section> : <div className="flex justify-end"><button ref={trigger} className="ww-button" onClick={() => setOpen(true)} aria-label={t('support')} aria-expanded={false} aria-controls={id}><MessageCircle size={18} aria-hidden="true" /><span className="hidden sm:inline">{t('support')}</span></button></div>}</div>;
}
