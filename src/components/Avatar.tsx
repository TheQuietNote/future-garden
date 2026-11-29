import { useState } from 'react';
import { CoverTheme, UserProfile } from '../types/domain';

const TONE_CLASSES: Record<CoverTheme, string> = {
  teal: 'bg-deep-teal text-fresh-mint',
  mint: 'bg-pale-mint text-deep-teal dark:bg-fresh-mint dark:text-deep-teal',
  violet: 'bg-soft-lavender text-deep-teal dark:bg-digital-violet dark:text-deep-teal',
  apricot: 'bg-light-apricot text-deep-teal dark:bg-apricot dark:text-deep-teal',
  forest: 'bg-forest-teal text-cloud',
};

interface AvatarProps {
  user?: Pick<UserProfile, 'displayName' | 'avatarUrl' | 'avatarTone'>;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-6 h-6 text-[10px]',
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-14 h-14 text-base',
  xl: 'w-20 h-20 text-xl',
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function Avatar({ user, size = 'md', className = '' }: AvatarProps) {
  const [imgError, setImgError] = useState(false);
  const displayName = user?.displayName ?? 'Reader';
  const tone = user?.avatarTone ?? 'teal';

  if (user?.avatarUrl && !imgError) {
    return (
      <img
        src={user.avatarUrl}
        alt={displayName}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className={`${SIZE_CLASSES[size]} rounded-full object-cover shrink-0 border border-hairline ${className}`}
      />
    );
  }

  return (
    <span
      aria-label={displayName}
      className={`${SIZE_CLASSES[size]} ${TONE_CLASSES[tone]} rounded-full inline-flex items-center justify-center font-semibold tracking-tight shrink-0 select-none ${className}`}
    >
      {getInitials(displayName)}
    </span>
  );
}
