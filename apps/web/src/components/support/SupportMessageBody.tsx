'use client';
import { Fragment } from 'react';
import Link from 'next/link';
import { useLocale } from '@/features/account/AppProviders';
import { parseSupportMessage } from '@/features/support/messageLinks';

export function SupportMessageBody({
  body,
  openInNewTab = false,
}: {
  body: string;
  openInNewTab?: boolean;
}) {
  const { t } = useLocale();
  const blocks = parseSupportMessage(body);
  const linkProps = openInNewTab ? { target: '_blank' as const, rel: 'noreferrer' } : {};

  if (blocks.every((block) => block.type === 'line' && block.parts.every((part) => part.type === 'text'))) {
    return <p>{body}</p>;
  }

  return (
    <div className="ww-msg-rich">
      {blocks.map((block, index) => {
        if (block.type === 'product') {
          return (
            <Link key={`${block.href}-${index}`} href={block.href} className="ww-chat-product-card" {...linkProps}>
              <span className="ww-chat-product-card-title">{block.title}</span>
              <span className="ww-chat-product-card-meta">
                {block.price ? <span className="ww-chat-product-card-price tabular-nums">{block.price}</span> : <span />}
                <span className="ww-chat-product-card-cta">{t('viewProduct')} ↗</span>
              </span>
            </Link>
          );
        }

        const isBlank = block.parts.every((part) => part.type === 'text' && !part.text.trim());
        if (isBlank) return null;

        return (
          <p key={`line-${index}`}>
            {block.parts.map((part, partIndex) =>
              part.type === 'link' ? (
                <Link key={`${part.href}-${partIndex}`} href={part.href} className="ww-chat-inline-link" {...linkProps}>
                  {part.label} ↗
                </Link>
              ) : (
                <Fragment key={`txt-${partIndex}`}>{part.text}</Fragment>
              ),
            )}
          </p>
        );
      })}
    </div>
  );
}
