import { useEffect, useState } from 'react';
import { Bell, BookOpen, Check, KeyRound, LogOut, MailCheck, PenLine, Shield } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import { GENRE_LIST, NotificationPreferences, WorkspaceMode } from '../types/domain';

const DEFAULT_NOTIF_PREFS: NotificationPreferences = {
  notifyFollows: true,
  notifyPublicationLikes: true,
  notifyPublicationComments: true,
  notifyCommentReplies: true,
  notifyCommunityReactions: true,
  notifyCommunityReplies: true,
  notifyFollowedPublications: true,
  notifyBookVaultUpdates: true,
  notifyReviews: true,
  notifyReviewHelpful: true,
  notifyListFollows: true,
  notifyGenreReleases: false,
  notifyCollectionUpdates: true,
  notifyRecommendations: false,
};

export function AccountSettingsPage() {
  const {
    currentUser,
    firebaseUser,
    updateCurrentUserProfile,
    updateWorkspacePreference,
    switchWorkspace,
    sendVerificationEmail,
    sendPasswordReset,
    signOutAccount,
    readingPrefs,
    setReadingPrefs,
    theme,
    toggleTheme,
    navigate,
    showToast,
  } = usePlatform();

  const [preferredWorkspace, setPreferredWorkspace] = useState<WorkspaceMode>(
    currentUser?.preferredWorkspace ?? 'reader',
  );
  const [savingWorkspace, setSavingWorkspace] = useState(false);

  const [readingInterests, setReadingInterests] = useState<string[]>(
    currentUser?.readingInterests ?? [],
  );
  const [followedTopicsInput, setFollowedTopicsInput] = useState<string>(
    (currentUser?.followedTopics ?? []).join(', '),
  );
  const [profileVisibility, setProfileVisibility] = useState<'public' | 'members'>(
    currentUser?.profileVisibility ?? 'public',
  );
  const [showReadingActivity, setShowReadingActivity] = useState<boolean>(
    currentUser?.showReadingActivity ?? true,
  );
  const [showCommunityActivity, setShowCommunityActivity] = useState<boolean>(
    currentUser?.showCommunityActivity ?? true,
  );
  const [showFollowersList, setShowFollowersList] = useState<boolean>(
    currentUser?.showFollowersList ?? true,
  );
  const [showPublicReviews, setShowPublicReviews] = useState<boolean>(
    currentUser?.showPublicReviews ?? true,
  );
  const [allowComments, setAllowComments] = useState<boolean>(
    currentUser?.allowComments ?? true,
  );

  const [notifPrefs, setNotifPrefs] = useState<NotificationPreferences>(DEFAULT_NOTIF_PREFS);
  const [loadingNotifPrefs, setLoadingNotifPrefs] = useState(false);
  const [savingNotifPrefs, setSavingNotifPrefs] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!currentUser) return;
    setPreferredWorkspace(currentUser.preferredWorkspace ?? 'reader');
    setReadingInterests(currentUser.readingInterests ?? []);
    setFollowedTopicsInput((currentUser.followedTopics ?? []).join(', '));
    setProfileVisibility(currentUser.profileVisibility ?? 'public');
    setShowReadingActivity(currentUser.showReadingActivity ?? true);
    setShowCommunityActivity(currentUser.showCommunityActivity ?? true);
    setShowFollowersList(currentUser.showFollowersList ?? true);
    setShowPublicReviews(currentUser.showPublicReviews ?? true);
    setAllowComments(currentUser.allowComments ?? true);
  }, [currentUser]);

  useEffect(() => {
    if (!currentUser) return;
    setLoadingNotifPrefs(true);
    apiRequest<{ preferences: NotificationPreferences }>('/api/notifications/preferences', {
      requireToken: true,
    })
      .then((res) => setNotifPrefs(res.preferences))
      .catch(() => {})
      .finally(() => setLoadingNotifPrefs(false));
  }, [currentUser]);

  if (!currentUser || !firebaseUser) {
    return (
      <AppShell>
        <div className="py-16 text-center space-y-4">
          <h1 className="font-serif text-2xl font-semibold text-ink">Account Settings</h1>
          <p className="text-sm text-secondary">
            Sign in to manage your account security, privacy, notification preferences, and reading interests.
          </p>
          <button
            type="button"
            onClick={() => navigate('auth')}
            className="px-5 py-2.5 rounded-lg bg-cta text-cta-fg text-sm font-semibold cursor-pointer"
          >
            Sign in or register
          </button>
        </div>
      </AppShell>
    );
  }

  const toggleInterest = (genre: string) => {
    setReadingInterests((prev) =>
      prev.includes(genre) ? prev.filter((g) => g !== genre) : [...prev, genre].slice(0, 8),
    );
  };

  const handleSavePrivacyAndInterests = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setStatusMsg(null);
    try {
      const followedTopics = followedTopicsInput
        .split(',')
        .map((t) => t.trim().toLowerCase().replace(/^#/, ''))
        .filter(Boolean)
        .slice(0, 12);
      await updateCurrentUserProfile({
        readingInterests,
        followedTopics,
        profileVisibility,
        showReadingActivity,
        showCommunityActivity,
        showFollowersList,
        showPublicReviews,
        allowComments,
      });
      setStatusMsg('Profile privacy and reading interests saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveNotificationPrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingNotifPrefs(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await apiRequest<{ preferences: NotificationPreferences }>(
        '/api/notifications/preferences',
        {
          method: 'PATCH',
          body: notifPrefs,
          requireToken: true,
        },
      );
      setNotifPrefs(res.preferences);
      setStatusMsg('Notification preferences updated.');
      showToast('Notification preferences saved');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save notification preferences.');
    } finally {
      setSavingNotifPrefs(false);
    }
  };

  const notifToggleItems: {
    key: keyof NotificationPreferences;
    label: string;
    description: string;
  }[] = [
    {
      key: 'notifyFollows',
      label: 'New followers',
      description: 'When someone starts following your reader & writer profile.',
    },
    {
      key: 'notifyPublicationLikes',
      label: 'Publication appreciations',
      description: 'When a reader appreciates one of your published works.',
    },
    {
      key: 'notifyPublicationComments',
      label: 'Comments on your publications',
      description: 'When readers leave responses on your essays, books, chapters, or poems.',
    },
    {
      key: 'notifyCommentReplies',
      label: 'Replies to your comments',
      description: 'When someone replies directly to your comment in a publication discussion.',
    },
    {
      key: 'notifyCommunityReactions',
      label: 'Community post reactions',
      description: 'When someone likes, celebrates, or marks your community post insightful.',
    },
    {
      key: 'notifyCommunityReplies',
      label: 'Community discussion replies',
      description: 'When someone replies to your community post or comment.',
    },
    {
      key: 'notifyFollowedPublications',
      label: 'New works from followed writers',
      description: 'When writers you follow publish a new piece or chapter.',
    },
    {
      key: 'notifyBookVaultUpdates',
      label: 'Book Vault updates',
      description: 'Campaign milestones, progress notes, and release announcements.',
    },
    {
      key: 'notifyReviews',
      label: 'Reader reviews on your publications',
      description: 'When a reader publishes a rating or review on your work.',
    },
    {
      key: 'notifyReviewHelpful',
      label: 'Helpful votes on your reviews',
      description: 'When another reader marks one of your reviews helpful.',
    },
    {
      key: 'notifyListFollows',
      label: 'Public reading list followers',
      description: 'When another reader saves or follows one of your public reading lists.',
    },
    {
      key: 'notifyCollectionUpdates',
      label: 'Curated collection updates',
      description: 'When new works are added to curated collections you follow.',
    },
    {
      key: 'notifyGenreReleases',
      label: 'New releases in your favourite genres (Opt-in)',
      description: 'Receive discovery alerts when notable works publish in your selected interests.',
    },
    {
      key: 'notifyRecommendations',
      label: 'Personalized discovery digests (Opt-in)',
      description: 'Occasional tailored recommendations based on your reading activity.',
    },
  ];

  return (
    <AppShell>
      <header className="pb-6 border-b border-hairline">
        <h1 className="font-serif text-3xl sm:text-[34px] font-semibold tracking-tight text-ink">
          Account &amp; Privacy Settings
        </h1>
        <p className="mt-1.5 text-sm text-secondary">
          Manage your sign-in security, reading interests, profile visibility, and notification preferences.
        </p>
      </header>

      <div className="py-8 space-y-8 max-w-2xl">
        {error && (
          <div className="p-4 rounded-lg bg-light-apricot/60 dark:bg-[#4A321F] border border-border-strong text-xs text-ink">
            {error}
          </div>
        )}
        {statusMsg && (
          <div className="p-4 rounded-lg bg-highlight border border-border-strong text-xs text-ink">
            {statusMsg}
          </div>
        )}

        {/* Security & Verification */}
        <section className="p-6 rounded-xl bg-card border border-hairline space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Shield className="w-4 h-4 text-secondary" />
            <h2>Account Security</h2>
          </div>

          <div className="space-y-3 text-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-hairline">
              <div>
                <div className="text-xs text-muted">Email address</div>
                <div className="font-medium text-ink">{currentUser.email ?? firebaseUser.email}</div>
              </div>
              <div className="flex items-center gap-2">
                {firebaseUser.emailVerified ? (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-secondary">
                    <MailCheck className="w-4 h-4" />
                    Verified
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      sendVerificationEmail().catch((err) =>
                        setError(err instanceof Error ? err.message : 'Failed to send email.'),
                      )
                    }
                    className="px-3 py-1.5 rounded-md border border-border-strong text-xs font-medium text-ink hover:bg-subtle cursor-pointer"
                  >
                    Send verification email
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="text-xs text-muted">Password recovery</div>
                <div className="text-xs text-secondary">
                  Send a password reset link to your email address.
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const targetEmail = currentUser.email ?? firebaseUser.email;
                  if (targetEmail) {
                    sendPasswordReset(targetEmail).catch((err) =>
                      setError(err instanceof Error ? err.message : 'Failed to send reset link.'),
                    );
                  }
                }}
                className="px-3.5 py-2 rounded-md border border-hairline text-xs font-medium text-ink hover:bg-subtle inline-flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Send reset email</span>
              </button>
            </div>
          </div>
        </section>

        {/* Workspace Preference */}
        <section className="p-6 rounded-xl bg-card border border-hairline space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-ink">Default Starting Workspace</h2>
              <p className="mt-1 text-xs text-secondary">
                Choose whether your account opens in the Reader workspace or Writer workspace. You
                can always switch workspaces anytime from the navigation bar.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(
              [
                {
                  id: 'reader' as const,
                  title: 'Reader workspace',
                  detail: 'Open on Discover, Following, Explore, Library, and Community.',
                  icon: BookOpen,
                },
                {
                  id: 'writer' as const,
                  title: 'Writer workspace',
                  detail: 'Open on Writer Overview, Drafts, Books & Chapters, and Analytics.',
                  icon: PenLine,
                },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = preferredWorkspace === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={savingWorkspace}
                  onClick={async () => {
                    setPreferredWorkspace(opt.id);
                    setSavingWorkspace(true);
                    setError(null);
                    try {
                      await updateWorkspacePreference({
                        preferredWorkspace: opt.id,
                        lastWorkspace: opt.id,
                      });
                      setStatusMsg(
                        `Default workspace set to ${opt.id === 'writer' ? 'Writer' : 'Reader'} workspace.`,
                      );
                      showToast('Workspace preference updated');
                    } catch (err) {
                      setError(
                        err instanceof Error ? err.message : 'Could not update workspace preference.',
                      );
                    } finally {
                      setSavingWorkspace(false);
                    }
                  }}
                  className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-highlight/55 border-border-strong'
                      : 'bg-canvas border-hairline hover:border-border-strong'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-2 text-xs font-semibold text-ink">
                      <Icon className="w-4 h-4 text-secondary" />
                      <span>{opt.title}</span>
                    </div>
                    {active && <Check className="w-4 h-4 text-ink shrink-0" />}
                  </div>
                  <p className="mt-1.5 text-xs text-secondary leading-relaxed">{opt.detail}</p>
                </button>
              );
            })}
          </div>

          <div className="pt-1 flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => switchWorkspace('reader', 'discover')}
              className="px-3 py-1.5 rounded-md border border-hairline text-secondary hover:text-ink hover:bg-subtle cursor-pointer"
            >
              Open Reader workspace
            </button>
            <button
              type="button"
              onClick={() => switchWorkspace('writer', 'writer-overview')}
              className="px-3 py-1.5 rounded-md border border-hairline text-secondary hover:text-ink hover:bg-subtle cursor-pointer"
            >
              Open Writer workspace
            </button>
          </div>
        </section>

        {/* Privacy & Reading Interests */}
        <form
          onSubmit={handleSavePrivacyAndInterests}
          className="p-6 rounded-xl bg-card border border-hairline space-y-6"
        >
          <div>
            <h2 className="text-sm font-semibold text-ink">Reading Interests</h2>
            <p className="mt-1 text-xs text-secondary">
              Displayed on your reader profile and used to personalize your Discover feed.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {GENRE_LIST.map((genre) => {
                const active = readingInterests.includes(genre);
                return (
                  <button
                    key={genre}
                    type="button"
                    onClick={() => toggleInterest(genre)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-highlight text-ink border border-border-strong'
                        : 'bg-elevated text-secondary hover:text-ink border border-hairline'
                    }`}
                  >
                    {genre}
                  </button>
                );
              })}
            </div>

            <div className="mt-4">
              <label
                htmlFor="followed-topics-input"
                className="block text-xs font-medium text-ink mb-1"
              >
                Followed topics (comma-separated, up to 12)
              </label>
              <input
                id="followed-topics-input"
                type="text"
                value={followedTopicsInput}
                onChange={(e) => setFollowedTopicsInput(e.target.value)}
                placeholder="e.g. lagos, urbanism, poetry, memoir, speculative"
                className="w-full px-3.5 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
              />
              <p className="mt-1 text-[11px] text-muted">
                Used to strengthen topic-based recommendations in Discover.
              </p>
            </div>
          </div>

          <div className="pt-5 border-t border-hairline space-y-4">
            <h2 className="text-sm font-semibold text-ink">Profile &amp; Social Privacy</h2>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="text-xs font-medium text-ink">Profile visibility</div>
                <div className="text-xs text-muted">
                  Choose whether your profile is public or visible only to signed-in members.
                </div>
              </div>
              <select
                value={profileVisibility}
                onChange={(e) =>
                  setProfileVisibility(e.target.value === 'members' ? 'members' : 'public')
                }
                className="px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
              >
                <option value="public">Public profile</option>
                <option value="members">Signed-in members only</option>
              </select>
            </div>

            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-xs font-medium text-ink">Show public reading lists on profile</div>
                <div className="text-xs text-muted">
                  Let visitors browse reading lists you mark public on your profile page.
                </div>
              </div>
              <input
                type="checkbox"
                checked={showReadingActivity}
                onChange={(e) => setShowReadingActivity(e.target.checked)}
                className="mt-1 accent-deep-teal"
              />
            </label>

            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-xs font-medium text-ink">Show community posts on profile</div>
                <div className="text-xs text-muted">
                  Display your public community notes and discussions on your profile tab.
                </div>
              </div>
              <input
                type="checkbox"
                checked={showCommunityActivity}
                onChange={(e) => setShowCommunityActivity(e.target.checked)}
                className="mt-1 accent-deep-teal"
              />
            </label>

            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-xs font-medium text-ink">Show followers &amp; following lists</div>
                <div className="text-xs text-muted">
                  Allow other readers to browse your followers and following lists.
                </div>
              </div>
              <input
                type="checkbox"
                checked={showFollowersList}
                onChange={(e) => setShowFollowersList(e.target.checked)}
                className="mt-1 accent-deep-teal"
              />
            </label>

            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-xs font-medium text-ink">Show public reviews on profile</div>
                <div className="text-xs text-muted">
                  Allow other readers to browse your published book and essay reviews on your profile.
                </div>
              </div>
              <input
                type="checkbox"
                checked={showPublicReviews}
                onChange={(e) => setShowPublicReviews(e.target.checked)}
                className="mt-1 accent-deep-teal"
              />
            </label>

            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-xs font-medium text-ink">Allow reader comments</div>
                <div className="text-xs text-muted">
                  Let signed-in readers respond on your published works.
                </div>
              </div>
              <input
                type="checkbox"
                checked={allowComments}
                onChange={(e) => setAllowComments(e.target.checked)}
                className="mt-1 accent-deep-teal"
              />
            </label>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save privacy & interests'}</span>
            </button>
          </div>
        </form>

        {/* Notification Preferences */}
        <form
          onSubmit={handleSaveNotificationPrefs}
          className="p-6 rounded-xl bg-card border border-hairline space-y-4"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Bell className="w-4 h-4 text-secondary" />
            <h2>Notification Preferences</h2>
          </div>
          <p className="text-xs text-secondary">
            Control which social and publishing events generate alerts in your Notifications feed.
          </p>

          {loadingNotifPrefs ? (
            <div className="h-32 rounded-lg bg-elevated animate-pulse" />
          ) : (
            <div className="divide-y divide-hairline">
              {notifToggleItems.map((item) => (
                <label
                  key={item.key}
                  className="py-3 flex items-start justify-between gap-4 cursor-pointer"
                >
                  <div>
                    <div className="text-xs font-medium text-ink">{item.label}</div>
                    <div className="text-xs text-muted">{item.description}</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={notifPrefs[item.key]}
                    onChange={(e) =>
                      setNotifPrefs((prev) => ({ ...prev, [item.key]: e.target.checked }))
                    }
                    className="mt-1 accent-deep-teal"
                  />
                </label>
              ))}
            </div>
          )}

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={savingNotifPrefs || loadingNotifPrefs}
              className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{savingNotifPrefs ? 'Saving...' : 'Save notification preferences'}</span>
            </button>
          </div>
        </form>

        {/* Reading Ergonomics */}
        <section className="p-6 rounded-xl bg-card border border-hairline space-y-4">
          <h2 className="text-sm font-semibold text-ink">Reading Appearance</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <div className="text-muted mb-1.5">Theme</div>
              <button
                type="button"
                onClick={toggleTheme}
                className="w-full py-2 px-3 rounded-md border border-hairline bg-canvas text-ink font-medium cursor-pointer"
              >
                {theme === 'light' ? 'Cloud Light' : 'Deep Teal Dark'}
              </button>
            </div>
            <div>
              <div className="text-muted mb-1.5">Body typeface</div>
              <select
                value={readingPrefs.fontFamily}
                onChange={(e) =>
                  setReadingPrefs({ fontFamily: e.target.value === 'sans' ? 'sans' : 'serif' })
                }
                className="w-full py-2 px-3 rounded-md border border-hairline bg-canvas text-ink"
              >
                <option value="serif">Editorial Serif</option>
                <option value="sans">Clean Sans</option>
              </select>
            </div>
            <div>
              <div className="text-muted mb-1.5">Text size</div>
              <select
                value={readingPrefs.fontSize}
                onChange={(e) =>
                  setReadingPrefs({
                    fontSize: e.target.value as 'sm' | 'md' | 'lg' | 'xl',
                  })
                }
                className="w-full py-2 px-3 rounded-md border border-hairline bg-canvas text-ink"
              >
                <option value="sm">Small</option>
                <option value="md">Default</option>
                <option value="lg">Large</option>
                <option value="xl">Extra large</option>
              </select>
            </div>
          </div>
        </section>

        {/* Sign Out */}
        <section className="pt-2 flex items-center justify-between gap-4">
          <div>
            <div className="text-sm font-semibold text-ink">Sign out</div>
            <div className="text-xs text-muted">
              Your drafts, publications, profile, and social activity remain saved in your account.
            </div>
          </div>
          <button
            type="button"
            onClick={signOutAccount}
            className="px-4 py-2 rounded-md border border-border-strong text-xs font-semibold text-ink hover:bg-subtle inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out</span>
          </button>
        </section>
      </div>
    </AppShell>
  );
}
