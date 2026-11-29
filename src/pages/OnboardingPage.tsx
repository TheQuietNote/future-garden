import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookOpen,
  Camera,
  Check,
  Compass,
  Feather,
  Layers,
  MessageSquare,
  Plus,
  RefreshCw,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { Avatar } from '../components/Avatar';
import { BrandMark } from '../components/BrandMark';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import {
  ExternalLink as ProfileLink,
  ONBOARDING_INTEREST_OPTIONS,
  OnboardingIntent,
  Publication,
  UserProfile,
  WorkspaceMode,
} from '../types/domain';

const STEP_LABELS = [
  'Welcome',
  'Profile',
  'Interests',
  'Discover',
  'Workspace',
  'Ready',
] as const;

export function OnboardingPage() {
  const {
    currentUser,
    authLoading,
    followingIds,
    bookmarkedIds,
    toggleFollow,
    toggleBookmark,
    uploadImage,
    saveOnboardingProgress,
    switchWorkspace,
    refreshDiscover,
    navigate,
    showToast,
  } = usePlatform();

  const [step, setStep] = useState<number>(1);
  const initializedRef = useRef(false);

  // Step 2: Profile Setup
  const [displayName, setDisplayName] = useState('');
  const [handle, setHandle] = useState('');
  const [bio, setBio] = useState('');
  const [location, setLocation] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [externalLinks, setExternalLinks] = useState<ProfileLink[]>([]);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const [handleStatus, setHandleStatus] = useState<{
    checking: boolean;
    available: boolean | null;
    reason?: string;
  }>({ checking: false, available: true });

  // Step 3: Reading Interests
  const [selectedInterests, setSelectedInterests] = useState<string[]>([]);

  // Step 4: Recommendations
  const [recWriters, setRecWriters] = useState<UserProfile[]>([]);
  const [recPublications, setRecPublications] = useState<Publication[]>([]);
  const [recOffset, setRecOffset] = useState(0);
  const [hasMoreRecs, setHasMoreRecs] = useState(false);
  const [loadingRecs, setLoadingRecs] = useState(false);

  // Step 5: Initial Workspace Intent
  const [intent, setIntent] = useState<OnboardingIntent>('both');

  // Shared UI state
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  // Hydrate initial state from persisted PostgreSQL user profile (resumes incomplete sessions)
  useEffect(() => {
    if (!currentUser || initializedRef.current) return;
    initializedRef.current = true;

    const resumeStep = Math.max(1, Math.min(6, currentUser.onboardingStep ?? 1));
    setStep(resumeStep);
    setDisplayName(currentUser.displayName ?? '');
    setHandle(currentUser.handle ?? '');
    setBio(currentUser.bio ?? '');
    setLocation(currentUser.location ?? '');
    setAvatarUrl(currentUser.avatarUrl ?? null);
    setExternalLinks(currentUser.externalLinks ?? []);
    setSelectedInterests(currentUser.readingInterests ?? []);
    setIntent(currentUser.onboardingIntent ?? 'both');
  }, [currentUser]);

  // Live debounced username availability check on Step 2
  useEffect(() => {
    if (step !== 2 || !currentUser) return;
    const normalized = handle.trim().toLowerCase().replace(/^@/, '');
    if (!normalized) {
      setHandleStatus({ checking: false, available: false, reason: 'Please enter a username.' });
      return;
    }

    let cancelled = false;
    setHandleStatus((prev) => ({ ...prev, checking: true }));
    const timer = window.setTimeout(async () => {
      try {
        const res = await apiRequest<{
          available: boolean;
          normalized: string;
          reason?: string;
        }>(`/api/username-availability?handle=${encodeURIComponent(normalized)}`);
        if (!cancelled) {
          setHandleStatus({
            checking: false,
            available: res.available,
            reason: res.reason,
          });
        }
      } catch {
        if (!cancelled) {
          setHandleStatus({ checking: false, available: null });
        }
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [handle, step, currentUser]);

  const loadRecommendations = useCallback(
    async (offsetVal: number) => {
      setLoadingRecs(true);
      try {
        const query = new URLSearchParams({
          interests: selectedInterests.join(','),
          offset: String(offsetVal),
          limit: '4',
        });
        const data = await apiRequest<{
          writers: UserProfile[];
          publications: Publication[];
          hasMoreWriters: boolean;
          hasMorePublications: boolean;
        }>(`/api/onboarding/recommendations?${query.toString()}`);
        setRecWriters(data.writers);
        setRecPublications(data.publications);
        setHasMoreRecs(Boolean(data.hasMoreWriters || data.hasMorePublications));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load suggestions.');
      } finally {
        setLoadingRecs(false);
      }
    },
    [selectedInterests],
  );

  useEffect(() => {
    if (step === 4) {
      loadRecommendations(recOffset);
    }
  }, [step, recOffset, loadRecommendations]);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    setError(null);
    try {
      const url = await uploadImage(file);
      setAvatarUrl(url);
      showToast('Profile picture uploaded');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload photo.');
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  };

  const toggleInterest = (interest: string) => {
    setSelectedInterests((prev) =>
      prev.includes(interest)
        ? prev.filter((item) => item !== interest)
        : [...prev, interest].slice(0, 10),
    );
  };

  const handleNextFromStep1 = async () => {
    setSaving(true);
    setError(null);
    try {
      await saveOnboardingProgress({ step: 2 });
      setStep(2);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save progress.');
    } finally {
      setSaving(false);
    }
  };

  const handleNextFromStep2 = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (displayName.trim().length < 2) {
      setError('Display name must be at least 2 characters.');
      return;
    }
    if (handleStatus.available === false) {
      setError(handleStatus.reason ?? 'Please choose an available username.');
      return;
    }
    setSaving(true);
    try {
      const cleanedLinks = externalLinks
        .map((l) => ({ label: l.label.trim(), url: l.url.trim() }))
        .filter((l) => l.label && l.url);

      const updated = await saveOnboardingProgress({
        step: 3,
        displayName: displayName.trim(),
        handle: handle.trim().toLowerCase().replace(/^@/, ''),
        bio: bio.trim(),
        location: location.trim(),
        avatarUrl,
        externalLinks: cleanedLinks,
      });
      setHandle(updated.handle);
      setStep(3);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save profile details.');
    } finally {
      setSaving(false);
    }
  };

  const handleNextFromStep3 = async (skip = false) => {
    setSaving(true);
    setError(null);
    try {
      await saveOnboardingProgress({
        step: 4,
        readingInterests: skip ? [] : selectedInterests,
      });
      setRecOffset(0);
      setStep(4);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save reading interests.');
    } finally {
      setSaving(false);
    }
  };

  const handleNextFromStep4 = async () => {
    setSaving(true);
    setError(null);
    try {
      await saveOnboardingProgress({ step: 5 });
      setStep(5);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not continue.');
    } finally {
      setSaving(false);
    }
  };

  const handleNextFromStep5 = async () => {
    setSaving(true);
    setError(null);
    try {
      const targetWorkspace: WorkspaceMode = intent === 'writing' ? 'writer' : 'reader';
      await saveOnboardingProgress({
        step: 6,
        intent,
        preferredWorkspace: targetWorkspace,
        lastWorkspace: targetWorkspace,
      });
      setStep(6);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save workspace preference.');
    } finally {
      setSaving(false);
    }
  };

  const handleCompleteOnboarding = async (overrideWorkspace?: WorkspaceMode) => {
    setSaving(true);
    setError(null);
    try {
      const defaultWs: WorkspaceMode = intent === 'writing' ? 'writer' : 'reader';
      const targetWs = overrideWorkspace ?? defaultWs;
      await saveOnboardingProgress({
        step: 6,
        completed: true,
        intent,
        preferredWorkspace: defaultWs,
        lastWorkspace: targetWs,
      });
      await refreshDiscover();
      showToast(
        targetWs === 'writer'
          ? 'Welcome to your Writer workspace'
          : 'Welcome to Future Garden',
      );
      switchWorkspace(targetWs, targetWs === 'writer' ? 'writer-overview' : 'discover');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not finish onboarding.');
    } finally {
      setSaving(false);
    }
  };

  const handleBack = () => {
    setError(null);
    setStep((prev) => Math.max(1, prev - 1));
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center p-6">
        <div className="w-full max-w-xl h-72 rounded-2xl bg-elevated animate-pulse" />
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div className="min-h-screen bg-canvas text-ink flex items-center justify-center p-6">
        <div className="max-w-md w-full p-8 rounded-2xl bg-card border border-hairline text-center space-y-5">
          <div className="flex justify-center">
            <BrandMark />
          </div>
          <h1 className="font-serif text-2xl font-semibold text-ink">Sign in to begin onboarding</h1>
          <p className="text-sm text-secondary leading-relaxed">
            Create an account or sign in with Google or email to personalize your reading and
            writing workspace.
          </p>
          <button
            type="button"
            onClick={() => navigate('auth')}
            className="w-full py-2.5 px-4 rounded-lg bg-cta text-cta-fg text-sm font-semibold cursor-pointer"
          >
            Continue to sign in
          </button>
        </div>
      </div>
    );
  }

  const groupedInterests = {
    'Fiction & Poetry': ONBOARDING_INTEREST_OPTIONS.filter((o) => o.group === 'Fiction & Poetry'),
    'Essays & Ideas': ONBOARDING_INTEREST_OPTIONS.filter((o) => o.group === 'Essays & Ideas'),
    'Society & Practice': ONBOARDING_INTEREST_OPTIONS.filter(
      (o) => o.group === 'Society & Practice',
    ),
  };

  const chosenWorkspaceLabel =
    intent === 'writing'
      ? 'Writer Overview'
      : intent === 'both'
        ? 'Discover (with Writer Workspace ready)'
        : 'Discover';

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      {/* Minimal Distraction-Free Top Rail */}
      <header className="sticky top-0 z-20 bg-canvas/95 backdrop-blur-md border-b border-hairline">
        <div className="max-w-4xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-6">
          <BrandMark />
          <div className="hidden sm:flex items-center gap-3 text-xs text-muted">
            {STEP_LABELS.map((label, idx) => {
              const num = idx + 1;
              const isCurrent = num === step;
              const isDone = num < step;
              return (
                <div key={label} className="flex items-center gap-2">
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      isCurrent
                        ? 'text-ink font-semibold'
                        : isDone
                          ? 'text-secondary'
                          : 'text-muted'
                    }`}
                  >
                    0{num}
                  </span>
                  <span
                    className={
                      isCurrent
                        ? 'text-ink font-semibold'
                        : isDone
                          ? 'text-secondary'
                          : 'text-muted'
                    }
                  >
                    {label}
                  </span>
                  {idx < STEP_LABELS.length - 1 && (
                    <span aria-hidden="true" className="text-hairline">
                      /
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          <span className="sm:hidden font-mono text-xs text-secondary tabular-nums">
            Step {step} / 6
          </span>
        </div>
        {/* Thin editorial progress bar */}
        <div className="h-[2px] bg-elevated w-full">
          <div
            className="h-full bg-deep-teal dark:bg-fresh-mint transition-all duration-300"
            style={{ width: `${(step / 6) * 100}%` }}
          />
        </div>
      </header>

      {/* Main Onboarding Stage */}
      <main className="flex-1 flex items-start sm:items-center justify-center px-4 sm:px-8 py-8 sm:py-12">
        <div className="w-full max-w-3xl">
          {error && (
            <div
              role="alert"
              className="mb-6 p-4 rounded-xl bg-light-apricot/60 dark:bg-[#4A321F] border border-border-strong text-xs text-ink"
            >
              {error}
            </div>
          )}

          {/* STEP 1: WELCOME */}
          {step === 1 && (
            <section className="p-7 sm:p-11 rounded-2xl bg-card border border-hairline space-y-8">
              <div className="space-y-4 max-w-2xl">
                <div className="text-xs font-mono text-secondary">Step 01 · Welcome</div>
                <h1 className="font-serif text-3xl sm:text-[42px] font-semibold leading-[1.12] tracking-tight text-ink text-balance">
                  A living digital garden for readers, writers, and ideas.
                </h1>
                <p className="text-[15px] sm:text-base text-secondary leading-relaxed">
                  Welcome{displayName ? `, ${displayName.split(' ')[0]}` : ''}. With one account,
                  you can move seamlessly between quiet, comfortable reading and a dedicated
                  creative publishing workspace.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 pt-2 border-t border-hairline">
                <div className="pt-4 space-y-2">
                  <BookOpen className="w-5 h-5 text-deep-teal dark:text-fresh-mint" />
                  <h2 className="text-sm font-semibold text-ink">Discover &amp; Read</h2>
                  <p className="text-xs text-secondary leading-relaxed">
                    Explore essays, books, serialized stories, and poetry curated around your
                    interests, with your library and reading progress synced across visits.
                  </p>
                </div>
                <div className="pt-4 space-y-2">
                  <MessageSquare className="w-5 h-5 text-deep-teal dark:text-fresh-mint" />
                  <h2 className="text-sm font-semibold text-ink">Follow &amp; Discuss</h2>
                  <p className="text-xs text-secondary leading-relaxed">
                    Follow writers and fellow readers, join threaded conversations, share public
                    reading lists, and exchange notes in the community.
                  </p>
                </div>
                <div className="pt-4 space-y-2">
                  <Feather className="w-5 h-5 text-deep-teal dark:text-fresh-mint" />
                  <h2 className="text-sm font-semibold text-ink">Write &amp; Publish</h2>
                  <p className="text-xs text-secondary leading-relaxed">
                    Switch to the Writer workspace anytime to draft essays, structure multi-chapter
                    books, and grow your own audience.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between pt-4 border-t border-hairline">
                <span className="text-xs text-muted">Takes about 2 minutes · Saved automatically</span>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleNextFromStep1}
                  className="px-6 py-2.5 rounded-lg bg-cta text-cta-fg text-sm font-semibold inline-flex items-center gap-2 hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer whitespace-nowrap"
                >
                  <span>{saving ? 'Starting...' : 'Set up your profile'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </section>
          )}

          {/* STEP 2: PROFILE SETUP */}
          {step === 2 && (
            <form
              onSubmit={handleNextFromStep2}
              className="p-7 sm:p-10 rounded-2xl bg-card border border-hairline space-y-7"
            >
              <div className="space-y-1.5">
                <div className="text-xs font-mono text-secondary">Step 02 · Identity</div>
                <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-ink tracking-tight">
                  Establish your reader &amp; writer profile
                </h1>
                <p className="text-sm text-secondary">
                  This unified identity represents you across comments, reading lists, community
                  notes, and anything you publish.
                </p>
              </div>

              {/* Avatar Upload */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-5 p-4 rounded-xl bg-elevated border border-hairline">
                <div className="relative inline-block self-start">
                  <Avatar
                    user={{
                      ...currentUser,
                      displayName: displayName || currentUser.displayName,
                      avatarUrl,
                    }}
                    size="xl"
                  />
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={() => avatarInputRef.current?.click()}
                    aria-label="Upload profile picture"
                    className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-cta text-cta-fg border-2 border-card flex items-center justify-center cursor-pointer hover:opacity-90"
                  >
                    <Camera className="w-3.5 h-3.5" />
                  </button>
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={handleAvatarUpload}
                    className="hidden"
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="text-sm font-semibold text-ink">Profile photo</div>
                  <p className="text-xs text-secondary">
                    Upload a JPG, PNG, or WebP portrait (up to 2 MB), or keep your current avatar.
                  </p>
                  <div className="flex items-center gap-3 pt-1">
                    <button
                      type="button"
                      disabled={uploadingAvatar}
                      onClick={() => avatarInputRef.current?.click()}
                      className="text-xs font-semibold text-ink underline underline-offset-4 cursor-pointer"
                    >
                      {uploadingAvatar ? 'Uploading...' : avatarUrl ? 'Change photo' : 'Upload photo'}
                    </button>
                    {avatarUrl && (
                      <button
                        type="button"
                        onClick={() => setAvatarUrl(null)}
                        className="text-xs text-muted hover:text-ink cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="ob-display-name"
                    className="block text-xs font-medium text-secondary mb-1.5"
                  >
                    Display name or pen name
                  </label>
                  <input
                    id="ob-display-name"
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Chisom Okafor"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-ink focus:border-ink"
                  />
                </div>

                <div>
                  <label
                    htmlFor="ob-handle"
                    className="block text-xs font-medium text-secondary mb-1.5"
                  >
                    Unique username
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-mono text-muted">
                      @
                    </span>
                    <input
                      id="ob-handle"
                      type="text"
                      required
                      value={handle}
                      onChange={(e) =>
                        setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))
                      }
                      placeholder="your_handle"
                      className="w-full pl-8 pr-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm font-mono text-ink focus:border-ink"
                    />
                  </div>
                  <div className="mt-1.5 min-h-[16px] text-[11px]">
                    {handleStatus.checking ? (
                      <span className="text-muted">Checking availability...</span>
                    ) : handleStatus.available === true ? (
                      <span className="text-deep-teal dark:text-fresh-mint font-medium inline-flex items-center gap-1">
                        <Check className="w-3 h-3" />
                        <span>@{handle} is available</span>
                      </span>
                    ) : handleStatus.available === false ? (
                      <span className="text-amber-700 dark:text-apricot font-medium">
                        {handleStatus.reason ?? 'Username unavailable'}
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="ob-bio" className="block text-xs font-medium text-secondary mb-1.5">
                  Short biography
                </label>
                <textarea
                  id="ob-bio"
                  rows={3}
                  maxLength={500}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Tell readers and writers what you love reading, exploring, or working on..."
                  className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-ink focus:border-ink"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="ob-location"
                    className="block text-xs font-medium text-secondary mb-1.5"
                  >
                    Location <span className="text-muted">(optional)</span>
                  </label>
                  <input
                    id="ob-location"
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Lagos, London, Toronto..."
                    className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-ink focus:border-ink"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-secondary">
                      Profile links <span className="text-muted">(optional)</span>
                    </span>
                    {externalLinks.length < 3 && (
                      <button
                        type="button"
                        onClick={() =>
                          setExternalLinks((prev) => [...prev, { label: '', url: '' }])
                        }
                        className="inline-flex items-center gap-1 text-xs font-medium text-ink hover:text-secondary cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add link</span>
                      </button>
                    )}
                  </div>
                  {externalLinks.length === 0 ? (
                    <p className="text-xs text-muted pt-1">
                      Add a personal website, newsletter, or portfolio link if you like.
                    </p>
                  ) : (
                    externalLinks.map((link, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          type="text"
                          placeholder="Label"
                          value={link.label}
                          onChange={(e) =>
                            setExternalLinks((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, label: e.target.value } : item,
                              ),
                            )
                          }
                          className="w-2/5 px-2.5 py-2 rounded-lg bg-canvas border border-hairline text-xs text-ink"
                        />
                        <input
                          type="url"
                          placeholder="https://..."
                          value={link.url}
                          onChange={(e) =>
                            setExternalLinks((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, url: e.target.value } : item,
                              ),
                            )
                          }
                          className="flex-1 px-2.5 py-2 rounded-lg bg-canvas border border-hairline text-xs text-ink"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setExternalLinks((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label="Remove link"
                          className="p-1.5 text-muted hover:text-ink cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between pt-4 border-t border-hairline">
                <button
                  type="button"
                  onClick={handleBack}
                  className="px-4 py-2 rounded-lg text-xs font-medium text-secondary hover:text-ink inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
                <button
                  type="submit"
                  disabled={saving || uploadingAvatar || handleStatus.available === false}
                  className="px-6 py-2.5 rounded-lg bg-cta text-cta-fg text-sm font-semibold inline-flex items-center gap-2 hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <span>{saving ? 'Saving...' : 'Continue to interests'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          )}

          {/* STEP 3: READING INTERESTS */}
          {step === 3 && (
            <section className="p-7 sm:p-10 rounded-2xl bg-card border border-hairline space-y-7">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="text-xs font-mono text-secondary">Step 03 · Reading Interests</div>
                  <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-ink tracking-tight">
                    What do you love to read?
                  </h1>
                  <p className="text-sm text-secondary">
                    Choose as many topics as speak to you. We use these to personalize your initial
                    Discover feed and suggest writers—you can change them anytime.
                  </p>
                </div>
                <span className="font-mono text-xs text-secondary tabular-nums shrink-0">
                  {selectedInterests.length} selected
                </span>
              </div>

              <div className="space-y-6">
                {(Object.keys(groupedInterests) as (keyof typeof groupedInterests)[]).map(
                  (group) => (
                    <div key={group} className="space-y-2.5">
                      <h2 className="text-xs font-semibold text-muted">{group}</h2>
                      <div className="flex flex-wrap gap-2">
                        {groupedInterests[group].map((item) => {
                          const selected = selectedInterests.includes(item.id);
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => toggleInterest(item.id)}
                              aria-pressed={selected}
                              className={`px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
                                selected
                                  ? 'bg-highlight text-ink border-deep-teal dark:border-fresh-mint font-semibold'
                                  : 'bg-elevated text-secondary border-hairline hover:text-ink hover:border-border-strong'
                              }`}
                            >
                              {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                              <span>{item.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ),
                )}
              </div>

              <div className="flex items-center justify-between pt-4 border-t border-hairline gap-3">
                <button
                  type="button"
                  onClick={handleBack}
                  className="px-4 py-2 rounded-lg text-xs font-medium text-secondary hover:text-ink inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleNextFromStep3(true)}
                    className="px-3.5 py-2 text-xs font-medium text-secondary hover:text-ink cursor-pointer"
                  >
                    Skip for now
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleNextFromStep3(false)}
                    className="px-6 py-2.5 rounded-lg bg-cta text-cta-fg text-sm font-semibold inline-flex items-center gap-2 hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    <span>{saving ? 'Saving...' : 'Discover voices'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* STEP 4: DISCOVER WRITERS & PUBLICATIONS */}
          {step === 4 && (
            <section className="p-7 sm:p-10 rounded-2xl bg-card border border-hairline space-y-7">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="text-xs font-mono text-secondary">
                    Step 04 · Discover Writers &amp; Stories
                  </div>
                  <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-ink tracking-tight">
                    Voices &amp; works picked for you
                  </h1>
                  <p className="text-sm text-secondary">
                    Follow writers whose work interests you or save pieces to your Library. This
                    step is completely optional.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={loadingRecs}
                  onClick={() => setRecOffset((prev) => (hasMoreRecs ? prev + 4 : 0))}
                  className="px-3 py-1.5 rounded-lg border border-hairline text-xs font-medium text-secondary hover:text-ink hover:bg-subtle inline-flex items-center gap-1.5 shrink-0 cursor-pointer self-start sm:self-auto"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingRecs ? 'animate-spin' : ''}`} />
                  <span>Explore more recommendations</span>
                </button>
              </div>

              {loadingRecs ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="h-28 rounded-xl bg-elevated animate-pulse" />
                  <div className="h-28 rounded-xl bg-elevated animate-pulse" />
                  <div className="h-28 rounded-xl bg-elevated animate-pulse" />
                  <div className="h-28 rounded-xl bg-elevated animate-pulse" />
                </div>
              ) : (
                <div className="space-y-7">
                  {/* Suggested Writers */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-xs font-semibold text-muted inline-flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5" />
                        <span>Suggested writers</span>
                      </h2>
                      <span className="text-xs text-muted tabular-nums">
                        {followingIds.length} following
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      {recWriters.map((writer) => {
                        const isFollowing = followingIds.includes(writer.id);
                        return (
                          <div
                            key={writer.id}
                            className="p-4 rounded-xl bg-elevated border border-hairline flex items-start justify-between gap-3"
                          >
                            <div className="flex items-start gap-3 min-w-0">
                              <Avatar user={writer} size="md" />
                              <div className="min-w-0">
                                <div className="text-sm font-semibold text-ink truncate">
                                  {writer.displayName}
                                </div>
                                <div className="text-xs text-muted truncate">
                                  @{writer.handle}
                                  {writer.genres[0] ? ` · ${writer.genres[0]}` : ''}
                                </div>
                                {writer.bio && (
                                  <p className="mt-1 text-xs text-secondary line-clamp-2 leading-relaxed">
                                    {writer.bio}
                                  </p>
                                )}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => toggleFollow(writer.id)}
                              className={`px-3 py-1.5 rounded-md text-xs font-semibold shrink-0 transition-colors cursor-pointer ${
                                isFollowing
                                  ? 'bg-highlight text-ink border border-hairline'
                                  : 'bg-cta text-cta-fg hover:opacity-90'
                              }`}
                            >
                              {isFollowing ? 'Following' : 'Follow'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Suggested Publications */}
                  {recPublications.length > 0 && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h2 className="text-xs font-semibold text-muted inline-flex items-center gap-1.5">
                          <Compass className="w-3.5 h-3.5" />
                          <span>Suggested reading to save</span>
                        </h2>
                        <span className="text-xs text-muted tabular-nums">
                          {bookmarkedIds.length} saved
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        {recPublications.map((pub) => {
                          const saved = bookmarkedIds.includes(pub.id);
                          return (
                            <div
                              key={pub.id}
                              className="p-4 rounded-xl bg-elevated border border-hairline flex flex-col justify-between gap-3"
                            >
                              <div>
                                <div className="text-[11px] text-muted flex items-center gap-1.5">
                                  <span className="capitalize">{pub.format}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>{pub.author?.displayName ?? 'Writer'}</span>
                                  <span aria-hidden="true">·</span>
                                  <span className="tabular-nums">{pub.readTimeMinutes} min</span>
                                </div>
                                <div className="mt-1 font-serif text-base font-semibold text-ink leading-snug line-clamp-2">
                                  {pub.title}
                                </div>
                                {pub.excerpt && (
                                  <p className="mt-1 text-xs text-secondary line-clamp-2 leading-relaxed">
                                    {pub.excerpt}
                                  </p>
                                )}
                              </div>
                              <div className="flex items-center justify-between pt-2 border-t border-hairline">
                                <span className="text-[11px] text-muted truncate">
                                  {pub.genres.slice(0, 2).join(' · ')}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => toggleBookmark(pub.id)}
                                  className={`px-3 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 shrink-0 cursor-pointer ${
                                    saved
                                      ? 'bg-highlight text-ink font-semibold'
                                      : 'border border-hairline text-secondary hover:text-ink hover:bg-card'
                                  }`}
                                >
                                  <Bookmark className="w-3.5 h-3.5" />
                                  <span>{saved ? 'Saved' : 'Save'}</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between pt-4 border-t border-hairline gap-3">
                <button
                  type="button"
                  onClick={handleBack}
                  className="px-4 py-2 rounded-lg text-xs font-medium text-secondary hover:text-ink inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleNextFromStep4}
                    className="px-3.5 py-2 text-xs font-medium text-secondary hover:text-ink cursor-pointer"
                  >
                    Skip
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleNextFromStep4}
                    className="px-6 py-2.5 rounded-lg bg-cta text-cta-fg text-sm font-semibold inline-flex items-center gap-2 hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    <span>{saving ? 'Saving...' : 'Choose your workspace'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* STEP 5: CHOOSE INITIAL EXPERIENCE */}
          {step === 5 && (
            <section className="p-7 sm:p-10 rounded-2xl bg-card border border-hairline space-y-7">
              <div className="space-y-1.5">
                <div className="text-xs font-mono text-secondary">
                  Step 05 · Starting Workspace
                </div>
                <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-ink tracking-tight">
                  How would you like to begin?
                </h1>
                <p className="text-sm text-secondary">
                  This only sets where you land first. Every account has full access to both the
                  Reader and Writer workspaces, and you can switch anytime with one click.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {(
                  [
                    {
                      id: 'reading' as const,
                      title: 'Primarily reading',
                      subtitle: 'Start in Discover',
                      description:
                        'Focus on discovering stories, following writers, curating your library, and joining community discussions.',
                      icon: BookOpen,
                    },
                    {
                      id: 'writing' as const,
                      title: 'Primarily writing',
                      subtitle: 'Start in Writer Overview',
                      description:
                        'Open straight into your writing desk to draft essays, structure books and chapters, and track readership.',
                      icon: Feather,
                    },
                    {
                      id: 'both' as const,
                      title: 'Both reading and writing',
                      subtitle: 'Start in Discover · Switch anytime',
                      description:
                        'Begin in your personalized Discover feed with the Writer workspace immediately available in the switcher.',
                      icon: Layers,
                    },
                  ] as const
                ).map((option) => {
                  const Icon = option.icon;
                  const active = intent === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => setIntent(option.id)}
                      aria-pressed={active}
                      className={`p-5 rounded-xl border text-left flex flex-col justify-between gap-4 transition-colors cursor-pointer ${
                        active
                          ? 'bg-highlight/70 border-deep-teal dark:border-fresh-mint'
                          : 'bg-elevated border-hairline hover:border-border-strong'
                      }`}
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <Icon className="w-5 h-5 text-ink" />
                          {active && (
                            <span className="w-5 h-5 rounded-full bg-cta text-cta-fg inline-flex items-center justify-center">
                              <Check className="w-3 h-3" />
                            </span>
                          )}
                        </div>
                        <div>
                          <div className="text-sm font-semibold text-ink">{option.title}</div>
                          <div className="mt-0.5 text-[11px] font-mono text-secondary">
                            {option.subtitle}
                          </div>
                        </div>
                        <p className="text-xs text-secondary leading-relaxed">
                          {option.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between pt-4 border-t border-hairline">
                <button
                  type="button"
                  onClick={handleBack}
                  className="px-4 py-2 rounded-lg text-xs font-medium text-secondary hover:text-ink inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleNextFromStep5}
                  className="px-6 py-2.5 rounded-lg bg-cta text-cta-fg text-sm font-semibold inline-flex items-center gap-2 hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <span>{saving ? 'Saving...' : 'Review & finish'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </section>
          )}

          {/* STEP 6: COMPLETION */}
          {step === 6 && (
            <section className="p-7 sm:p-11 rounded-2xl bg-card border border-hairline space-y-8">
              <div className="flex flex-col sm:flex-row sm:items-center gap-5">
                <Avatar
                  user={{
                    ...currentUser,
                    displayName: displayName || currentUser.displayName,
                    avatarUrl,
                  }}
                  size="xl"
                />
                <div className="space-y-1.5">
                  <div className="text-xs font-mono text-deep-teal dark:text-fresh-mint inline-flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>All set · Ready to begin</span>
                  </div>
                  <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-ink tracking-tight">
                    Welcome, {displayName || currentUser.displayName}.
                  </h1>
                  <p className="text-sm text-secondary">
                    @{handle || currentUser.handle} · Your unified reader and writer account is
                    ready.
                  </p>
                </div>
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-5 border-y border-hairline text-xs">
                <div>
                  <dt className="text-muted">Starting workspace</dt>
                  <dd className="mt-1 font-semibold text-ink">{chosenWorkspaceLabel}</dd>
                </div>
                <div>
                  <dt className="text-muted">Reading interests</dt>
                  <dd className="mt-1 font-semibold text-ink tabular-nums">
                    {selectedInterests.length > 0
                      ? `${selectedInterests.length} topics saved`
                      : 'Open to everything'}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">Following &amp; saved</dt>
                  <dd className="mt-1 font-semibold text-ink tabular-nums">
                    {followingIds.length} writers · {bookmarkedIds.length} saved
                  </dd>
                </div>
              </dl>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={handleBack}
                  className="px-4 py-2 rounded-lg text-xs font-medium text-secondary hover:text-ink inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Adjust preference</span>
                </button>

                <div className="flex flex-wrap items-center gap-3">
                  {intent === 'both' && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleCompleteOnboarding('writer')}
                      className="px-4 py-2.5 rounded-lg border border-border-strong text-xs font-semibold text-ink hover:bg-subtle cursor-pointer whitespace-nowrap"
                    >
                      Open Writer Workspace
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleCompleteOnboarding()}
                    className="px-6 py-2.5 rounded-lg bg-cta text-cta-fg text-sm font-semibold inline-flex items-center gap-2 hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    <span>
                      {saving
                        ? 'Opening workspace...'
                        : intent === 'writing'
                          ? 'Enter Writer Overview'
                          : 'Enter Discover'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
