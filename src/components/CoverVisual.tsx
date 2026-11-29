import { useState } from 'react';
import { CoverTheme, PublicationFormat } from '../types/domain';

interface CoverVisualProps {
  src?: string | null;
  title: string;
  subtitle?: string;
  authorName?: string;
  format: PublicationFormat;
  theme: CoverTheme;
  aspect?: 'landscape' | 'portrait' | 'square' | 'wide';
  className?: string;
}

const ASPECT_CLASSES = {
  landscape: 'aspect-[4/3]',
  portrait: 'aspect-[3/4]',
  square: 'aspect-square',
  wide: 'aspect-[16/9]',
};

const TYPOGRAPHIC_SURFACES: Record<
  CoverTheme,
  { bg: string; ink: string; rule: string; accent: string }
> = {
  teal: {
    bg: 'bg-[#183B35]',
    ink: 'text-[#F5F3E9]',
    rule: 'border-[#B8F0C8]/30',
    accent: 'text-[#B8F0C8]',
  },
  mint: {
    bg: 'bg-[#E1F8E8] dark:bg-[#1E4A40]',
    ink: 'text-[#183B35] dark:text-[#F5F3E9]',
    rule: 'border-[#183B35]/15 dark:border-[#B8F0C8]/25',
    accent: 'text-[#355C52] dark:text-[#B8F0C8]',
  },
  violet: {
    bg: 'bg-[#D8CCFF] dark:bg-[#2F2852]',
    ink: 'text-[#183B35] dark:text-[#F5F3E9]',
    rule: 'border-[#183B35]/15 dark:border-[#D8CCFF]/25',
    accent: 'text-[#4C3599] dark:text-[#D8CCFF]',
  },
  apricot: {
    bg: 'bg-[#FFE0C2] dark:bg-[#4A321F]',
    ink: 'text-[#183B35] dark:text-[#F5F3E9]',
    rule: 'border-[#183B35]/15 dark:border-[#FFB45F]/30',
    accent: 'text-[#7F4712] dark:text-[#FFB45F]',
  },
  forest: {
    bg: 'bg-[#355C52]',
    ink: 'text-[#F5F3E9]',
    rule: 'border-[#F5F3E9]/25',
    accent: 'text-[#B8F0C8]',
  },
};

const FORMAT_LABELS: Record<PublicationFormat, string> = {
  essay: 'Essay',
  article: 'Article',
  blog: 'Blog Post',
  book: 'Book Edition',
  series: 'Serialized Story',
  chapter: 'Chapter',
  poetry: 'Poetry',
  post: 'Dispatch',
};

export function CoverVisual({
  src,
  title,
  authorName,
  format,
  theme,
  aspect = 'landscape',
  className = '',
}: CoverVisualProps) {
  const [failed, setFailed] = useState(false);
  const surface = TYPOGRAPHIC_SURFACES[theme] ?? TYPOGRAPHIC_SURFACES.teal;

  if (src && !failed) {
    return (
      <div
        className={`relative overflow-hidden bg-subtle ${ASPECT_CLASSES[aspect]} ${className}`}
      >
        <img
          src={src}
          alt={`Cover artwork for ${title}`}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden flex flex-col justify-between p-5 select-none ${surface.bg} ${surface.ink} ${ASPECT_CLASSES[aspect]} ${className}`}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 200 200"
        className="absolute -right-8 -top-8 w-36 h-36 opacity-15 pointer-events-none"
      >
        <circle cx="100" cy="100" r="80" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="100" cy="100" r="48" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <line x1="20" y1="100" x2="180" y2="100" stroke="currentColor" strokeWidth="1" />
      </svg>

      <div className={`relative z-10 text-xs font-medium tracking-wide ${surface.accent}`}>
        {FORMAT_LABELS[format] ?? 'Publication'}
      </div>

      <div className="relative z-10 my-auto py-3">
        <p className="font-serif text-lg sm:text-xl font-semibold leading-snug line-clamp-3">
          {title}
        </p>
      </div>

      <div
        className={`relative z-10 pt-2.5 border-t ${surface.rule} flex items-center justify-between text-xs opacity-85`}
      >
        <span className="truncate">{authorName ?? 'Future Garden'}</span>
      </div>
    </div>
  );
}
