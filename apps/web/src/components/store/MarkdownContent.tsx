'use client';
import Link from 'next/link';
import { Fragment, type ReactNode } from 'react';
import { optimizeCloudinaryUrl } from '@/lib/media';
import { isValidCloudinaryUrl } from '@/lib/validation';

function isSafeHref(href: string): 'internal' | 'external' | 'contact' | null {
  if (href.startsWith('/') && !href.startsWith('//')) return 'internal';
  if (href.startsWith('https://')) return 'external';
  if (href.startsWith('mailto:') || href.startsWith('tel:')) return 'contact';
  return null;
}

export function isSafeMarkdownImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!isValidCloudinaryUrl(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      !parsed.username &&
      !parsed.password &&
      !parsed.port &&
      /^\/[^/]+\/image\/upload\/.+/.test(parsed.pathname) &&
      !/\.(svg|html?)(?:$|[?#])/i.test(trimmed)
    );
  } catch {
    return false;
  }
}

function renderInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(\[[^\]]+\]\(([^)\s]+)\)|`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) nodes.push(text.slice(lastIndex, match.index));
    const token = match[0];
    if (token.startsWith('[')) {
      const splitIdx = token.indexOf('](');
      const label = token.slice(1, splitIdx);
      const href = match[2] ?? '';
      const kind = isSafeHref(href);
      if (kind === 'internal') {
        nodes.push(
          <Link key={`a-${key++}`} href={href} className="ww-policy-link">
            {label}
          </Link>,
        );
      } else if (kind === 'external') {
        nodes.push(
          <a
            key={`a-${key++}`}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="ww-policy-link"
          >
            {label}
          </a>,
        );
      } else if (kind === 'contact') {
        nodes.push(
          <a key={`a-${key++}`} href={href} className="ww-policy-link">
            {label}
          </a>,
        );
      } else {
        nodes.push(label);
      }
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code key={`c-${key++}`} className="ww-policy-code">
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(<strong key={`b-${key++}`}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(<em key={`i-${key++}`}>{token.slice(1, -1)}</em>);
    }
    lastIndex = pattern.lastIndex;
  }
  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes;
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

const IMAGE_LINE_PATTERN = /^!\[([^\]]*)\]\(([^)\s]+)\)$/;

export function renderSafeMarkdown(
  markdown: string,
  options: { allowCloudinaryImages?: boolean } = {},
): ReactNode[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let index = 0;

  while (index < lines.length) {
    const raw = lines[index] ?? '';
    const line = raw.trim();
    if (!line) {
      index += 1;
      continue;
    }

    if (line === '---' || line === '***') {
      blocks.push(<hr key={`hr-${index}`} />);
      index += 1;
      continue;
    }

    const imageMatch = options.allowCloudinaryImages ? IMAGE_LINE_PATTERN.exec(line) : null;
    if (imageMatch) {
      const alt = (imageMatch[1] ?? '').trim();
      const url = (imageMatch[2] ?? '').trim();
      if (isSafeMarkdownImageUrl(url)) {
        blocks.push(
          <figure key={`img-${index}`} className="ww-markdown-figure">
            <div data-theme="dark" className="ww-media-frame ww-markdown-image-frame">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={optimizeCloudinaryUrl(url, 1200)}
                alt={alt}
                loading="lazy"
                decoding="async"
              />
            </div>
            {alt && <figcaption className="ww-muted">{alt}</figcaption>}
          </figure>,
        );
        index += 1;
        continue;
      }
    }

    if (line.startsWith('### ')) {
      blocks.push(<h3 key={`h3-${index}`}>{renderInline(line.slice(4).trim())}</h3>);
      index += 1;
      continue;
    }

    if (line.startsWith('## ')) {
      blocks.push(<h2 key={`h2-${index}`}>{renderInline(line.slice(3).trim())}</h2>);
      index += 1;
      continue;
    }

    if (line.startsWith('# ')) {
      blocks.push(<h2 key={`h1-${index}`}>{renderInline(line.slice(2).trim())}</h2>);
      index += 1;
      continue;
    }

    if (line.startsWith('> ')) {
      const start = index;
      const quoteLines: string[] = [];
      while (index < lines.length && (lines[index] ?? '').trim().startsWith('> ')) {
        quoteLines.push((lines[index] ?? '').trim().slice(2).trim());
        index += 1;
      }
      blocks.push(
        <blockquote key={`q-${start}`} className="ww-policy-callout">
          {quoteLines.map((item, i) => (
            <p key={i}>{renderInline(item)}</p>
          ))}
        </blockquote>,
      );
      continue;
    }

    if (
      line.startsWith('|') &&
      index + 1 < lines.length &&
      isTableSeparator(lines[index + 1] ?? '')
    ) {
      const start = index;
      const headers = splitTableRow(line);
      index += 2;
      const rows: string[][] = [];
      while (index < lines.length && (lines[index] ?? '').trim().startsWith('|')) {
        rows.push(splitTableRow(lines[index] ?? ''));
        index += 1;
      }
      blocks.push(
        <div key={`tbl-${start}`} className="ww-policy-table-wrap">
          <table className="ww-policy-table">
            <thead>
              <tr>
                {headers.map((header, i) => (
                  <th key={i} scope="col">
                    {renderInline(header)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {headers.map((_, colIndex) => (
                    <td key={colIndex}>{renderInline(row[colIndex] ?? '')}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      const start = index;
      const items: string[] = [];
      while (index < lines.length && /^[-*]\s+/.test((lines[index] ?? '').trim())) {
        items.push((lines[index] ?? '').trim().replace(/^[-*]\s+/, ''));
        index += 1;
      }
      blocks.push(
        <ul key={`ul-${start}`}>
          {items.map((item, i) => (
            <li key={i}>{renderInline(item)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const start = index;
      const items: string[] = [];
      while (index < lines.length && /^\d+\.\s+/.test((lines[index] ?? '').trim())) {
        items.push((lines[index] ?? '').trim().replace(/^\d+\.\s+/, ''));
        index += 1;
      }
      blocks.push(
        <ol key={`ol-${start}`}>
          {items.map((item, i) => (
            <li key={i}>{renderInline(item)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    const start = index;
    const paraLines: string[] = [];
    while (
      index < lines.length &&
      (lines[index] ?? '').trim() !== '' &&
      !/^(#{1,3}\s+|>\s+|[-*]\s+|\d+\.\s+|\||---$|\*\*\*$)/.test((lines[index] ?? '').trim()) &&
      !(options.allowCloudinaryImages && IMAGE_LINE_PATTERN.test((lines[index] ?? '').trim()))
    ) {
      paraLines.push((lines[index] ?? '').trim());
      index += 1;
    }
    blocks.push(
      <p key={`p-${start}`}>
        {paraLines.map((part, i) => (
          <Fragment key={i}>
            {i > 0 && <br />}
            {renderInline(part)}
          </Fragment>
        ))}
      </p>,
    );
  }

  return blocks;
}

export function MarkdownContent({
  markdown,
  allowCloudinaryImages = false,
  className = 'ww-policy-body break-words',
}: {
  markdown: string;
  allowCloudinaryImages?: boolean;
  className?: string;
}) {
  return <div className={className}>{renderSafeMarkdown(markdown, { allowCloudinaryImages })}</div>;
}
