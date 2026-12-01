import { apiRequest } from './api';

export type ShareTargetType =
  | 'publication'
  | 'profile'
  | 'community_post'
  | 'reading_list'
  | 'vault_campaign'
  | 'collection';

export function buildShareUrl(targetType: ShareTargetType, slugOrId: string): string {
  const base = `${window.location.origin}${window.location.pathname}`;
  const encoded = encodeURIComponent(slugOrId);
  switch (targetType) {
    case 'publication':
      return `${base}#/read/${encoded}`;
    case 'profile':
      return `${base}#/writer/${encoded}`;
    case 'community_post':
      return `${base}#/community/${encoded}`;
    case 'reading_list':
      return `${base}#/list/${encoded}`;
    case 'vault_campaign':
      return `${base}#/vault/${encoded}`;
    case 'collection':
      return `${base}#/collection/${encoded}`;
  }
}

export async function shareEntity(params: {
  targetType: ShareTargetType;
  targetId: string;
  slugOrId: string;
  title: string;
  text?: string;
}): Promise<{ channel: 'native_share' | 'copy_link'; url: string }> {
  const url = buildShareUrl(params.targetType, params.slugOrId);
  let channel: 'native_share' | 'copy_link' = 'copy_link';

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: params.title,
        text: params.text ?? params.title,
        url,
      });
      channel = 'native_share';
    } catch (err) {
      // If user dismissed native share dialog, do not error; fallback only if unsupported
      if (err instanceof Error && err.name === 'AbortError') {
        return { channel: 'native_share', url };
      }
      await copyToClipboard(url);
    }
  } else {
    await copyToClipboard(url);
  }

  // Record share event non-blockingly in PostgreSQL
  apiRequest('/api/shares', {
    method: 'POST',
    body: {
      targetType: params.targetType,
      targetId: params.targetId,
      channel,
    },
  }).catch(() => {});

  return { channel, url };
}

async function copyToClipboard(text: string): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // fall through
    }
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  try {
    document.execCommand('copy');
  } finally {
    document.body.removeChild(textarea);
  }
}
