import { useCallback, useEffect, useState } from 'react';
import { FileEdit, PenLine, Send, Trash2 } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import { Publication } from '../types/domain';

export function WriterDraftsPage() {
  const { currentUser, authLoading, navigate, refreshDiscover, showToast } = usePlatform();
  const [drafts, setDrafts] = useState<Publication[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadDrafts = useCallback(async () => {
    if (!currentUser) {
      setDrafts([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await apiRequest<{ publications: Publication[] }>(
        '/api/publications?feed=mine',
        { requireToken: true },
      );
      setDrafts(data.publications.filter((p) => p.status === 'draft'));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load drafts.');
    } finally {
      setLoading(false);
    }
  }, [currentUser, showToast]);

  useEffect(() => {
    if (!authLoading) {
      loadDrafts();
    }
  }, [authLoading, loadDrafts]);

  const handlePublishDraft = async (draft: Publication) => {
    setBusyId(draft.id);
    try {
      await apiRequest(`/api/publications/${encodeURIComponent(draft.id)}/quick`, {
        method: 'PATCH',
        body: { status: 'published' },
        requireToken: true,
      });
      setDrafts((prev) => prev.filter((d) => d.id !== draft.id));
      await refreshDiscover();
      showToast(`"${draft.title || 'Draft'}" published`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not publish draft.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteDraft = async (draftId: string) => {
    if (confirmDeleteId !== draftId) {
      setConfirmDeleteId(draftId);
      return;
    }
    setBusyId(draftId);
    try {
      await apiRequest(`/api/publications/${encodeURIComponent(draftId)}`, {
        method: 'DELETE',
        requireToken: true,
      });
      setDrafts((prev) => prev.filter((d) => d.id !== draftId));
      setConfirmDeleteId(null);
      showToast('Draft deleted');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete draft.');
    } finally {
      setBusyId(null);
    }
  };

  if (!authLoading && !currentUser) {
    return (
      <AppShell>
        <div className="py-16 text-center space-y-4">
          <h1 className="font-serif text-2xl font-semibold text-ink">Drafts</h1>
          <p className="text-sm text-secondary">Sign in to access your saved drafts.</p>
          <button
            type="button"
            onClick={() => navigate('auth')}
            className="px-5 py-2.5 rounded-lg bg-cta text-cta-fg text-sm font-semibold cursor-pointer"
          >
            Sign in
          </button>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <header className="pb-6 border-b border-hairline flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-mono text-secondary">Writer Workspace · Works in Progress</div>
          <h1 className="font-serif text-3xl sm:text-[34px] font-semibold tracking-tight text-ink">
            Drafts
          </h1>
          <p className="text-sm text-secondary">
            Unpublished manuscripts, essays, chapters, and poems saved safely to your account.
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate('write', 'new')}
          className="px-4 py-2 rounded-lg bg-cta text-cta-fg text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 cursor-pointer self-start sm:self-auto whitespace-nowrap"
        >
          <PenLine className="w-3.5 h-3.5" />
          <span>New Draft</span>
        </button>
      </header>

      <section className="py-5">
        {loading || authLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-20 rounded-xl bg-elevated animate-pulse" />
            ))}
          </div>
        ) : drafts.length === 0 ? (
          <div className="py-16 text-center space-y-3">
            <FileEdit className="w-6 h-6 text-muted mx-auto" />
            <h2 className="font-serif text-xl font-semibold text-ink">No active drafts</h2>
            <p className="text-sm text-secondary max-w-sm mx-auto">
              Every work you start in the Publishing Workspace autosaves here until you publish it.
            </p>
            <button
              type="button"
              onClick={() => navigate('write', 'new')}
              className="px-4 py-2 rounded-lg bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
            >
              Start a new draft
            </button>
          </div>
        ) : (
          <div className="divide-y divide-hairline">
            {drafts.map((draft) => (
              <article
                key={draft.id}
                className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="min-w-0 space-y-1">
                  <button
                    type="button"
                    onClick={() => navigate('write', draft.id)}
                    className="text-left font-serif text-lg font-semibold text-ink hover:text-secondary truncate block max-w-full cursor-pointer"
                  >
                    {draft.title || 'Untitled Draft'}
                  </button>
                  <div className="text-xs text-muted flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                    <span className="capitalize font-medium text-secondary">{draft.format}</span>
                    <span aria-hidden="true">·</span>
                    <span>Draft</span>
                    <span aria-hidden="true">·</span>
                    <span>{draft.wordCount.toLocaleString()} words</span>
                    <span aria-hidden="true">·</span>
                    <span>Last edited {draft.updatedAt}</span>
                  </div>
                  {draft.excerpt && (
                    <p className="text-xs text-secondary line-clamp-1 max-w-2xl pt-0.5">
                      {draft.excerpt}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => navigate('write', draft.id)}
                    className="px-3.5 py-1.5 rounded-md bg-cta text-cta-fg text-xs font-semibold hover:opacity-90 cursor-pointer whitespace-nowrap"
                  >
                    Continue editing
                  </button>
                  <button
                    type="button"
                    disabled={busyId === draft.id}
                    onClick={() => handlePublishDraft(draft)}
                    className="px-3 py-1.5 rounded-md border border-hairline text-xs font-medium text-ink hover:bg-subtle inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Publish</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === draft.id}
                    onClick={() => handleDeleteDraft(draft.id)}
                    aria-label={`Delete draft ${draft.title || 'Untitled Draft'}`}
                    className={`px-2.5 py-1.5 rounded-md text-xs inline-flex items-center gap-1 cursor-pointer ${
                      confirmDeleteId === draft.id
                        ? 'bg-apricot/25 text-ink font-semibold'
                        : 'text-muted hover:text-ink hover:bg-subtle'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{confirmDeleteId === draft.id ? 'Confirm delete' : 'Delete'}</span>
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </AppShell>
  );
}
