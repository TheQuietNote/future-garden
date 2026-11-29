interface BrandMarkProps {
  compact?: boolean;
  onClick?: () => void;
}

/**
 * Temporary neutral working wordmark ("Future Garden") with a replaceable
 * abstract geometric botanical-grid symbol (deliberately avoiding an open-book cliché).
 */
export function BrandMark({ compact = false, onClick }: BrandMarkProps) {
  const content = (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
      <svg
        width="26"
        height="26"
        viewBox="0 0 28 28"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          x="2"
          y="2"
          width="11"
          height="11"
          rx="2.5"
          className="fill-deep-teal dark:fill-fresh-mint"
        />
        <path
          d="M15 2H23.5C24.8807 2 26 3.11929 26 4.5V13H17.5C16.1193 13 15 11.8807 15 10.5V2Z"
          className="fill-fresh-mint dark:fill-digital-violet"
        />
        <path
          d="M2 15H10.5C11.8807 15 13 16.1193 13 17.5V26H4.5C3.11929 26 2 24.8807 2 23.5V15Z"
          className="fill-apricot"
        />
        <circle
          cx="20.5"
          cy="20.5"
          r="5.5"
          className="fill-digital-violet dark:fill-apricot"
        />
      </svg>
      {!compact && (
        <span className="text-[17px] font-semibold tracking-tight text-ink">
          Future Garden
        </span>
      )}
    </span>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="inline-flex items-center text-left hover:opacity-85 transition-opacity cursor-pointer"
        aria-label="Future Garden Home"
      >
        {content}
      </button>
    );
  }

  return content;
}
