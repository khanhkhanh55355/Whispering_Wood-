'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Check, Mail, Paperclip, SendHorizontal, X } from 'lucide-react';
import { useAccount, useLocale } from '@/features/account/AppProviders';
import { useLiveChat } from '@/features/support/useLiveChat';
import { useAttachments } from '@/features/support/useAttachments';
import { formatDate } from '@/lib/format';
import { Honeypot } from "@/components/ui/Honeypot";
import { Button } from '@/components/ui/Button';
import { SupportMessageBody } from './SupportMessageBody';

export interface FloatingLiveChatPanelProps {
  id: string;
  open: boolean;
  context?: string;
  productPreview: { title: string; slug: string } | null;
  messengerUrl?: string | null;
  onClose: () => void;
}

export function FloatingLiveChatPanel({
  id,
  open,
  context,
  productPreview,
  messengerUrl,
  onClose,
}: FloatingLiveChatPanelProps) {
  const { t, locale, errorText } = useLocale();
  const { user } = useAccount();
  const [body, setBody] = useState('');
  const [contactOpen, setContactOpen] = useState(false);
  const [contactSaved, setContactSaved] = useState(false);
  const chat = useLiveChat(open, context);
  const attachments = useAttachments();
  const panel = useRef<HTMLElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const committedRemaining = Math.max(0, 15 - chat.messages.reduce((total, message) => total + (message.attachments?.length ?? 0), 0));
  const remaining = Math.max(0, committedRemaining - attachments.files.length);
  const closed = chat.session?.status === 'CLOSED';
  const canAttach = !closed && !chat.busy && !attachments.uploading && remaining > 0 && attachments.files.length < 5;

  useEffect(() => {
    attachments.clear();
    setBody('');
    // Attachment URLs belong to the current identity and product conversation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, context]);

  useEffect(() => {
    if (open) panel.current?.focus();
  }, [open]);

  if (!open) return null;

  const submitMessage = async () => {
    const trimmed = body.trim();
    if (!trimmed || closed || attachments.uploading || chat.busy) return;
    if (await chat.send(trimmed, attachments.files.map(file => file.url))) {
      setBody('');
      attachments.clear();
    }
  };

  return (
    <section
      ref={panel}
      tabIndex={-1}
      role="region"
      aria-label={t('support')}
      id={id}
      className="ww-chat-panel"
      onKeyDown={event => {
        if (event.key === 'Escape') onClose();
      }}
    >
      <header className="ww-chat-header">
        <div className="ww-chat-header-top">
          <div className="ww-chat-title-wrap">
            <span className="ww-chat-launcher-dot" aria-hidden="true" />
            <h2>{t('support')}</h2>
          </div>
          <div className="ww-chat-header-actions">
            {messengerUrl && (
              <a className="ww-text-link ww-chat-fanpage" href={messengerUrl} target="_blank" rel="noreferrer">
                {t('messenger')} ↗
              </a>
            )}
            {!user && !closed && (
              <button
                type="button"
                className="ww-chat-icon-btn"
                aria-label={t('contact')}
                aria-expanded={contactOpen}
                data-active={contactOpen || contactSaved ? 'true' : undefined}
                title={t('contact')}
                onClick={() => setContactOpen(prev => !prev)}
              >
                <Mail size={16} aria-hidden="true" />
              </button>
            )}
            <button type="button" className="ww-chat-icon-btn" onClick={onClose} aria-label={t('close')}>
              <X size={17} aria-hidden="true" />
            </button>
          </div>
        </div>

        {context && (
          <div className="ww-chat-subbar">
            <span className="ww-chat-context-pill">
              <span className="ww-muted">{t('productContext')}</span>
              {productPreview && (
                <Link className="ww-text-link" href={`/san-pham/${encodeURIComponent(productPreview.slug)}`}>
                  {productPreview.title} ↗
                </Link>
              )}
            </span>
          </div>
        )}

        {!user && !closed && contactOpen && (
          <form
            className="ww-chat-contact-bar"
            onSubmit={event => {
              event.preventDefault();
              const form = event.currentTarget;
              const email = String(new FormData(form).get('contact') ?? '').trim().toLowerCase();
              if (!email) return;
              void chat.connect(false, email).then(active => {
                if (active) {
                  setContactSaved(true);
                  setContactOpen(false);
                }
              });
            }}
          >
            <input
              className="ww-input ww-chat-contact-input"
              name="contact"
              type="email"
              maxLength={254}
              required
              aria-label={t('contact')}
              placeholder={t('contact')}
            />
            <Button type="submit" className="ww-chat-icon-submit" disabled={chat.busy} aria-label={t('saveContact')}>
              <Check size={16} aria-hidden="true" />
            </Button>
          </form>
        )}
      </header>

      <div className="ww-chat-messages" role="log" aria-live="polite" aria-relevant="additions text">
        {chat.hasOlder && (
          <Button
            variant="secondary"
            onClick={() => {
              void chat.older();
            }}
            disabled={chat.busy}
          >
            {t('older')}
          </Button>
        )}
        {!chat.messages.length && (
          <div className="ww-chat-welcome">
            <p className="ww-chat-intro">{t('chatIntro')}</p>
            <p className="ww-muted ww-chat-empty-note">{t('emptyChat')}</p>
            {!closed && (
              <div className="ww-chat-prompts" role="group" aria-label={t('chatQuickPromptsLabel')}>
                {(['chatPromptAdvice', 'chatPromptOrderEta', 'chatPromptOrderCare'] as const).map(promptKey => {
                  const text = t(promptKey);
                  return (
                    <button
                      key={promptKey}
                      type="button"
                      className="ww-chat-prompt-btn"
                      disabled={chat.busy}
                      onClick={() => {
                        void chat.send(text, []);
                      }}
                    >
                      <span>{text}</span>
                      <span className="ww-chat-prompt-arrow" aria-hidden="true">↗</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
        {chat.messages.map(message => (
          <article key={message.id} className="ww-message" data-sender={message.senderType}>
            <SupportMessageBody body={message.body} />
            {message.attachments?.map((url, index) => (
              <a key={url} href={url} target="_blank" rel="noreferrer">
                {t('attachment')} {index + 1} ↗
              </a>
            ))}
            <time className="tabular-nums" dateTime={message.createdAt}>
              {formatDate(message.createdAt, locale, true)}
            </time>
          </article>
        ))}
      </div>

      <div className="ww-chat-composer">
        {chat.error && (
          <div role="alert" className="ww-chat-error-row ww-error">
            <p>{errorText(chat.error)}</p>
            <Button
              variant="secondary"
              disabled={chat.busy}
              onClick={() => {
                void chat.connect();
              }}
            >
              {t('retry')}
            </Button>
          </div>
        )}
        {chat.session?.status === 'CLOSED' ? (
          <div className="ww-chat-closed">
            <p className="ww-muted">{t('closedChat')}</p>
            <Button
              onClick={() => {
                attachments.clear();
                void chat.connect(true);
              }}
            >
              {t('newChat')}
            </Button>
          </div>
        ) : (
          <form
            className="ww-chat-form"
            onSubmit={event => {
              event.preventDefault();
              if (new FormData(event.currentTarget).get("website")) return;
              void submitMessage();
            }}
          >
            <Honeypot />
            {attachments.files.length > 0 && (
              <div className="ww-chat-attachment-chips">
                {attachments.files.map(file => (
                  <button
                    key={file.url}
                    type="button"
                    className="ww-chat-file-chip"
                    onClick={() => attachments.remove(file.url)}
                  >
                    <span>{t('removeFile')} · {file.name.slice(0, 14)}</span>
                    <X size={13} aria-hidden="true" />
                  </button>
                ))}
              </div>
            )}
            <div className="ww-chat-input-row">
              <input
                ref={fileInputRef}
                type="file"
                hidden
                aria-label={t('attachment')}
                accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                multiple
                disabled={!canAttach}
                onChange={event => {
                  const input = event.currentTarget;
                  const selected = input.files;
                  if (!selected?.length) return;
                  void (async () => {
                    const active = await chat.ensureSession();
                    if (!active) return;
                    await attachments.upload(selected, { conversationId: active.conversationId }, active.guestSessionToken, committedRemaining);
                  })()
                    .catch(chat.fail)
                    .finally(() => {
                      input.value = '';
                    });
                }}
              />
              <button
                type="button"
                className="ww-chat-icon-btn ww-chat-attach-btn"
                aria-label={`${t('attachmentHint')} (${remaining}/15)`}
                title={`${t('attachment')} · ${t('attachmentHint')} (${remaining}/15)`}
                disabled={!canAttach}
                onClick={() => fileInputRef.current?.click()}
              >
                <Paperclip size={16} aria-hidden="true" />
                <span className="ww-chat-attach-count tabular-nums" aria-hidden="true">{remaining}</span>
              </button>
              <textarea
                className="ww-input ww-chat-textarea"
                aria-label={t('message')}
                placeholder={t('message')}
                value={body}
                onChange={event => setBody(event.target.value)}
                onKeyDown={event => {
                  if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    void submitMessage();
                  }
                }}
                required
                maxLength={5000}
                rows={1}
                disabled={closed}
              />
              <Button
                type="submit"
                className="ww-chat-send-btn"
                aria-label={t('send')}
                title={t('send')}
                disabled={closed || attachments.uploading}
                state={chat.busy || attachments.uploading ? 'loading' : 'default'}
              >
                <SendHorizontal size={16} aria-hidden="true" />
              </Button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
