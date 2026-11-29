import React from 'react';
import { PublicationFormat, ReadingPreferences } from '../types/domain';

interface MarkdownBodyProps {
  content: string;
  format: PublicationFormat;
  prefs: ReadingPreferences;
  useDropCap?: boolean;
}

const FONT_SIZE_CLASSES: Record<ReadingPreferences['fontSize'], string> = {
  sm: 'text-[16px]',
  md: 'text-[18px]',
  lg: 'text-[20px]',
  xl: 'text-[22px]',
};

const LINE_HEIGHT_CLASSES: Record<ReadingPreferences['lineHeight'], string> = {
  snug: 'leading-[1.6]',
  relaxed: 'leading-[1.8]',
  loose: 'leading-[2.05]',
};

function isSafeHref(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.startsWith('/api/media/') || trimmed.startsWith('/src/assets/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function renderInlineFormatting(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('[')) {
      const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      if (linkMatch && isSafeHref(linkMatch[2])) {
        parts.push(
          <a
            key={`a-${key++}`}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-border-strong underline-offset-4 text-ink hover:text-violet-ink transition-colors"
          >
            {linkMatch[1]}
          </a>,
        );
      } else {
        parts.push(token);
      }
    } else if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={`b-${key++}`} className="font-semibold text-ink">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(
        <em key={`i-${key++}`} className="italic">
          {token.slice(1, -1)}
        </em>,
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

export function MarkdownBody({
  content,
  format,
  prefs,
  useDropCap = false,
}: MarkdownBodyProps) {
  const blocks = content.split(/\n\n+/).filter((b) => b.trim().length > 0);
  const isPoetry = format === 'poetry';

  const baseClass = [
    'prose-editorial',
    prefs.fontFamily === 'sans' ? 'prose-sans' : '',
    FONT_SIZE_CLASSES[prefs.fontSize],
    LINE_HEIGHT_CLASSES[prefs.lineHeight],
  ].join(' ');

  let firstParagraphRendered = false;

  return (
    <div className={`${baseClass} space-y-6`}>
      {blocks.map((rawBlock, index) => {
        const block = rawBlock.trim();

        // Standalone inline image: ![Caption](/api/media/...)
        const imgMatch = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(block);
        if (imgMatch && isSafeHref(imgMatch[2])) {
          return (
            <figure key={index} className="my-8">
              <img
                src={imgMatch[2]}
                alt={imgMatch[1] || 'Publication illustration'}
                referrerPolicy="no-referrer"
                loading="lazy"
                className="w-full rounded-lg border border-hairline object-cover max-h-[480px]"
              />
              {imgMatch[1] && (
                <figcaption className="mt-2 text-xs font-serif italic text-muted">
                  {imgMatch[1]}
                </figcaption>
              )}
            </figure>
          );
        }

        if (block.startsWith('## ')) {
          return (
            <h2
              key={index}
              className="font-serif text-2xl sm:text-[26px] font-semibold text-ink pt-4 tracking-tight leading-snug"
            >
              {block.slice(3)}
            </h2>
          );
        }

        if (block.startsWith('### ')) {
          return (
            <h3
              key={index}
              className="font-sans text-lg font-semibold text-ink pt-2 tracking-tight"
            >
              {block.slice(4)}
            </h3>
          );
        }

        if (block === '---' || block === '***') {
          return <hr key={index} className="my-8 border-hairline max-w-[140px] mx-auto" />;
        }

        if (block.startsWith('> ')) {
          const quoteText = block
            .split('\n')
            .map((line) => line.replace(/^>\s?/, ''))
            .join(' ');
          return (
            <blockquote
              key={index}
              className="my-8 py-6 border-y border-hairline font-serif italic text-xl sm:text-2xl leading-relaxed text-ink"
            >
              {renderInlineFormatting(quoteText)}
            </blockquote>
          );
        }

        if (block.split('\n').every((line) => line.trim().startsWith('- '))) {
          const items = block.split('\n').map((line) => line.trim().slice(2));
          return (
            <ul key={index} className="space-y-2 pl-5 list-disc marker:text-secondary">
              {items.map((item, idx) => (
                <li key={idx}>{renderInlineFormatting(item)}</li>
              ))}
            </ul>
          );
        }

        if (block.split('\n').every((line) => /^\d+\.\s+/.test(line.trim()))) {
          const items = block.split('\n').map((line) => line.trim().replace(/^\d+\.\s+/, ''));
          return (
            <ol key={index} className="space-y-2 pl-5 list-decimal marker:text-secondary">
              {items.map((item, idx) => (
                <li key={idx}>{renderInlineFormatting(item)}</li>
              ))}
            </ol>
          );
        }

        if (isPoetry) {
          return (
            <p key={index} className="whitespace-pre-line pl-0 sm:pl-4">
              {renderInlineFormatting(block)}
            </p>
          );
        }

        const shouldDropCap = useDropCap && !firstParagraphRendered;
        firstParagraphRendered = true;

        return (
          <p key={index} className={shouldDropCap ? 'prose-dropcap' : ''}>
            {renderInlineFormatting(block)}
          </p>
        );
      })}
    </div>
  );
}
