import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  User as FirebaseUser,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { apiRequest } from '../lib/api';
import { auth, googleAuthProvider } from '../lib/firebase';
import {
  AppSection,
  isAdminRole,
  OnboardingIntent,
  Publication,
  ReaderWalletSummary,
  ReadingList,
  ReadingPreferences,
  RouteState,
  UserProfile,
  WorkspaceMode,
} from '../types/domain';

const PREFS_STORAGE_KEY = 'future_garden_ui_prefs_v2';

const DEFAULT_READING_PREFS: ReadingPreferences = {
  fontSize: 'md',
  lineHeight: 'relaxed',
  fontFamily: 'serif',
};

const WRITER_SECTIONS = new Set<AppSection>([
  'writer-overview',
  'writer-publications',
  'writer-drafts',
  'writer-books',
  'write',
  'writer-analytics',
  'writer-earnings',
  'writer-vault',
]);

const ADMIN_SECTIONS = new Set<AppSection>([
  'admin',
  'admin-users',
  'admin-monetization',
  'admin-vault',
  'admin-discovery',
]);

const READER_SECTIONS = new Set<AppSection>([
  'discover',
  'following',
  'explore',
  'search',
  'library',
  'community',
  'read',
  'list',
  'writer',
  'vault',
  'vault-checkout',
  'wallet',
  'wallet-checkout',
  'collections',
  'collection',
]);

function loadUiPrefs(): { theme: 'light' | 'dark'; readingPrefs: ReadingPreferences } {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        theme: parsed.theme === 'dark' ? 'dark' : 'light',
        readingPrefs: parsed.readingPrefs ?? DEFAULT_READING_PREFS,
      };
    }
  } catch {
    // ignore
  }
  return { theme: 'light', readingPrefs: DEFAULT_READING_PREFS };
}

function parseRouteFromLocation(): RouteState {
  const hashRaw = window.location.hash.replace(/^#\/?/, '').trim();
  const pathRaw = window.location.pathname.replace(/^\/+/, '').trim();
  const rawWithQuery = hashRaw || pathRaw;
  const raw = rawWithQuery.split('?')[0].trim();
  if (!raw) return { section: 'discover' };

  const [first, ...rest] = raw.split('/');
  const param = rest.join('/');

  // Support nested admin URLs like /admin/book-vault, /admin/users, /admin/monetization, /admin/discovery
  if (first === 'admin' && rest.length > 0) {
    const sub = rest[0].toLowerCase();
    const subParam = rest.slice(1).join('/');
    if (sub === 'book-vault' || sub === 'vault') {
      return { section: 'admin-vault', param: subParam ? decodeURIComponent(subParam) : undefined };
    }
    if (sub === 'users' || sub === 'roles') {
      return { section: 'admin-users' };
    }
    if (sub === 'monetization' || sub === 'finance' || sub === 'wallets') {
      return { section: 'admin-monetization' };
    }
    if (sub === 'discovery') {
      return { section: 'admin-discovery' };
    }
  }

  const validSections: AppSection[] = [
    'discover',
    'following',
    'community',
    'explore',
    'search',
    'library',
    'write',
    'notifications',
    'profile',
    'read',
    'writer',
    'list',
    'auth',
    'onboarding',
    'settings',
    'writer-overview',
    'writer-publications',
    'writer-drafts',
    'writer-books',
    'writer-analytics',
    'writer-earnings',
    'writer-vault',
    'vault',
    'vault-checkout',
    'checkout',
    'wallet',
    'wallet-checkout',
    'collections',
    'collection',
    'admin',
    'admin-users',
    'admin-monetization',
    'admin-vault',
    'admin-discovery',
  ];

  if (validSections.includes(first as AppSection)) {
    return {
      section: first as AppSection,
      param: param ? decodeURIComponent(param) : undefined,
    };
  }
  return { section: 'discover' };
}

function hasExplicitRouteInLocation(): boolean {
  const hashRaw = window.location.hash.replace(/^#\/?/, '').trim();
  const pathRaw = window.location.pathname.replace(/^\/+/, '').trim();
  return Boolean(hashRaw || pathRaw);
}

function translateFirebaseError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code: unknown }).code)
      : '';
  switch (code) {
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in your Firebase Console (Authentication → Sign-in method). You can use Continue with Google immediately, or enable Email/Password in Firebase Console.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Please check your credentials and try again.';
    case 'auth/weak-password':
      return 'Please choose a password with at least 6 characters.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in window was closed before completing.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the sign-in popup. Please allow popups for this site and try again.';
    default:
      return err instanceof Error ? err.message : 'Authentication request failed.';
  }
}

export interface OnboardingSavePayload {
  step?: number;
  completed?: boolean;
  intent?: OnboardingIntent | null;
  preferredWorkspace?: WorkspaceMode;
  lastWorkspace?: WorkspaceMode;
  displayName?: string;
  handle?: string;
  bio?: string;
  location?: string;
  avatarUrl?: string | null;
  externalLinks?: { label: string; url: string }[];
  readingInterests?: string[];
  genres?: string[];
}

interface PlatformContextValue {
  route: RouteState;
  workspace: WorkspaceMode;
  switchWorkspace: (target: WorkspaceMode, explicitSection?: AppSection, param?: string) => void;
  navigate: (section: AppSection, param?: string) => void;
  openPublication: (slugOrId: string) => void;
  openWriter: (handleOrId: string) => void;
  requireSignIn: (returnTo?: RouteState) => boolean;
  returnAfterAuth: RouteState | null;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  readingPrefs: ReadingPreferences;
  setReadingPrefs: (patch: Partial<ReadingPreferences>) => void;

  // Real Firebase Auth + PostgreSQL account state
  firebaseUser: FirebaseUser | null;
  authLoading: boolean;
  currentUser: UserProfile | null;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (displayName: string, email: string, password: string) => Promise<void>;
  sendVerificationEmail: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  signOutAccount: () => Promise<void>;
  refreshMe: () => Promise<UserProfile | null>;
  updateCurrentUserProfile: (patch: Partial<UserProfile>) => Promise<UserProfile>;
  saveOnboardingProgress: (patch: OnboardingSavePayload) => Promise<UserProfile>;
  updateWorkspacePreference: (patch: {
    lastWorkspace?: WorkspaceMode;
    preferredWorkspace?: WorkspaceMode;
  }) => Promise<UserProfile | null>;

  // Live PostgreSQL data caches & mutations
  publications: Publication[];
  writers: UserProfile[];
  publicReadingLists: ReadingList[];
  feedLoading: boolean;
  feedError: string | null;
  refreshDiscover: () => Promise<void>;
  followingIds: string[];
  bookmarkedIds: string[];
  unreadNotificationsCount: number;
  setUnreadNotificationsCount: (count: number) => void;
  walletSummary: ReaderWalletSummary | null;
  refreshWalletSummary: () => Promise<ReaderWalletSummary | null>;

  toggleLike: (publicationId: string) => Promise<{ liked: boolean; likesCount: number } | null>;
  toggleBookmark: (publicationId: string) => Promise<boolean | null>;
  toggleFollow: (userId: string) => Promise<{ following: boolean; followersCount: number } | null>;
  uploadImage: (file: File) => Promise<string>;

  becomeWriter: () => Promise<UserProfile>;

  toastMessage: string | null;
  showToast: (message: string) => void;
  accessDeniedMessage: string | null;
  triggerAccessDenied: (message: string) => void;
  clearAccessDenied: () => void;
}

const PlatformContext = createContext<PlatformContextValue | null>(null);

export function PlatformProvider({ children }: { children: React.ReactNode }) {
  const initialUi = useMemo(loadUiPrefs, []);
  const initialRoute = useMemo(parseRouteFromLocation, []);
  const [theme, setTheme] = useState<'light' | 'dark'>(initialUi.theme);
  const [readingPrefs, setReadingPrefsState] = useState<ReadingPreferences>(
    initialUi.readingPrefs,
  );
  const [route, setRoute] = useState<RouteState>(initialRoute);
  const [workspace, setWorkspace] = useState<WorkspaceMode>(() =>
    WRITER_SECTIONS.has(initialRoute.section) ? 'writer' : 'reader',
  );
  const lastReaderRouteRef = useRef<RouteState>(
    READER_SECTIONS.has(initialRoute.section) ? initialRoute : { section: 'discover' },
  );
  const lastWriterRouteRef = useRef<RouteState>(
    WRITER_SECTIONS.has(initialRoute.section) ? initialRoute : { section: 'writer-overview' },
  );
  const initialSessionRedirectDoneRef = useRef(false);

  const [returnAfterAuth, setReturnAfterAuth] = useState<RouteState | null>(null);

  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);

  const [publications, setPublications] = useState<Publication[]>([]);
  const [writers, setWriters] = useState<UserProfile[]>([]);
  const [publicReadingLists, setPublicReadingLists] = useState<ReadingList[]>([]);
  const [feedLoading, setFeedLoading] = useState(true);
  const [feedError, setFeedError] = useState<string | null>(null);

  const [followingIds, setFollowingIds] = useState<string[]>([]);
  const [bookmarkedIds, setBookmarkedIds] = useState<string[]>([]);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState(0);
  const [walletSummary, setWalletSummary] = useState<ReaderWalletSummary | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [accessDeniedMessage, setAccessDeniedMessage] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
  }, []);

  const triggerAccessDenied = useCallback((message: string) => {
    setAccessDeniedMessage(message);
  }, []);

  const clearAccessDenied = useCallback(() => {
    setAccessDeniedMessage(null);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 3000);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify({ theme, readingPrefs }));
    } catch {
      // ignore
    }
  }, [theme, readingPrefs]);

  // Keep workspace & per-workspace route history aligned with current route
  useEffect(() => {
    if (WRITER_SECTIONS.has(route.section)) {
      setWorkspace('writer');
      lastWriterRouteRef.current = route;
    } else if (READER_SECTIONS.has(route.section)) {
      setWorkspace('reader');
      lastReaderRouteRef.current = route;
    }
  }, [route]);

  useEffect(() => {
    const onRouteChange = () => {
      setRoute(parseRouteFromLocation());
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    };
    window.addEventListener('hashchange', onRouteChange);
    window.addEventListener('popstate', onRouteChange);
    return () => {
      window.removeEventListener('hashchange', onRouteChange);
      window.removeEventListener('popstate', onRouteChange);
    };
  }, []);

  const navigate = useCallback((section: AppSection, param?: string) => {
    const hash = param ? `#/${section}/${encodeURIComponent(param)}` : `#/${section}`;
    if (window.location.hash !== hash) {
      window.location.hash = hash;
    } else {
      setRoute({ section, param });
    }
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  // Proactive global guard: immediately redirect unauthorized users off any admin URL
  useEffect(() => {
    if (authLoading) return;
    if (ADMIN_SECTIONS.has(route.section) && (!currentUser || !isAdminRole(currentUser.role))) {
      setAccessDeniedMessage(
        'Access denied: Administrator permissions are required to access the Admin Dashboard.',
      );
      navigate(currentUser ? 'discover' : 'auth');
    }
  }, [authLoading, currentUser, navigate, route.section]);

  const becomeWriter = useCallback(async (): Promise<UserProfile> => {
    const data = await apiRequest<{ profile: UserProfile }>('/api/me/become-writer', {
      method: 'POST',
      requireToken: true,
    });
    setCurrentUser(data.profile);
    showToast('Writer account activated. You can now publish and manage your works.');
    return data.profile;
  }, [showToast]);

  const openPublication = useCallback(
    (slugOrId: string) => {
      navigate('read', slugOrId);
    },
    [navigate],
  );

  const openWriter = useCallback(
    (handleOrId: string) => {
      if (currentUser && (currentUser.handle === handleOrId || currentUser.id === handleOrId)) {
        navigate('profile');
      } else {
        navigate('writer', handleOrId);
      }
    },
    [currentUser, navigate],
  );

  const requireSignIn = useCallback(
    (returnTo?: RouteState): boolean => {
      if (firebaseUser) return true;
      setReturnAfterAuth(returnTo ?? route);
      navigate('auth');
      showToast('Sign in to save, follow, or write.');
      return false;
    },
    [firebaseUser, navigate, route, showToast],
  );

  const updateWorkspacePreference = useCallback(
    async (patch: {
      lastWorkspace?: WorkspaceMode;
      preferredWorkspace?: WorkspaceMode;
    }): Promise<UserProfile | null> => {
      if (!auth.currentUser) return null;
      try {
        const data = await apiRequest<{ profile: UserProfile }>('/api/me/workspace', {
          method: 'PATCH',
          body: patch,
          requireToken: true,
        });
        setCurrentUser(data.profile);
        return data.profile;
      } catch (err) {
        console.error('Failed to persist workspace preference:', err);
        return null;
      }
    },
    [],
  );

  const switchWorkspace = useCallback(
    (target: WorkspaceMode, explicitSection?: AppSection, param?: string) => {
      if (target === 'writer' && !auth.currentUser) {
        setReturnAfterAuth({
          section: explicitSection ?? 'writer-overview',
          param,
        });
        navigate('auth');
        showToast('Sign in to open the Writer workspace.');
        return;
      }

      setWorkspace(target);
      if (auth.currentUser) {
        updateWorkspacePreference({ lastWorkspace: target });
      }

      if (explicitSection) {
        navigate(explicitSection, param);
        return;
      }

      if (target === 'writer') {
        const targetRoute = lastWriterRouteRef.current ?? { section: 'writer-overview' };
        navigate(targetRoute.section, targetRoute.param);
      } else {
        const targetRoute = lastReaderRouteRef.current ?? { section: 'discover' };
        navigate(targetRoute.section, targetRoute.param);
      }
    },
    [navigate, showToast, updateWorkspacePreference],
  );

  const refreshDiscover = useCallback(async () => {
    setFeedLoading(true);
    setFeedError(null);
    try {
      const [feedData, writersData, listsData] = await Promise.all([
        apiRequest<{ publications: Publication[] }>('/api/publications?feed=for-you'),
        apiRequest<{ writers: UserProfile[] }>('/api/writers'),
        apiRequest<{ readingLists: ReadingList[] }>('/api/reading-lists/public'),
      ]);
      setPublications(feedData.publications);
      setWriters(writersData.writers);
      setPublicReadingLists(listsData.readingLists);
    } catch (err) {
      setFeedError(err instanceof Error ? err.message : 'Unable to load publications.');
    } finally {
      setFeedLoading(false);
    }
  }, []);

  const refreshWalletSummary = useCallback(async (): Promise<ReaderWalletSummary | null> => {
    if (!auth.currentUser) {
      setWalletSummary(null);
      return null;
    }
    try {
      const res = await apiRequest<{ wallet: ReaderWalletSummary }>('/api/wallet/summary', {
        requireToken: true,
      });
      setWalletSummary(res.wallet);
      return res.wallet;
    } catch {
      return null;
    }
  }, []);

  const refreshMe = useCallback(async (): Promise<UserProfile | null> => {
    if (!auth.currentUser) {
      setCurrentUser(null);
      setFollowingIds([]);
      setBookmarkedIds([]);
      setUnreadNotificationsCount(0);
      setWalletSummary(null);
      return null;
    }
    try {
      const data = await apiRequest<{
        profile: UserProfile;
        followingIds: string[];
        bookmarkedIds: string[];
        unreadNotificationsCount: number;
      }>('/api/me', { requireToken: true });
      setCurrentUser(data.profile);
      setFollowingIds(data.followingIds);
      setBookmarkedIds(data.bookmarkedIds);
      setUnreadNotificationsCount(data.unreadNotificationsCount);
      void refreshWalletSummary();
      return data.profile;
    } catch (err) {
      console.error('Failed to sync authenticated profile:', err);
      return null;
    }
  }, [refreshWalletSummary]);

  // Listen to persistent Firebase Auth sessions & enforce onboarding / workspace restoration
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        const profile = await refreshMe();
        if (profile) {
          if (profile.onboardingCompleted === false) {
            // Incomplete onboarding always resumes in the onboarding flow
            navigate('onboarding');
          } else if (!initialSessionRedirectDoneRef.current) {
            initialSessionRedirectDoneRef.current = true;
            const currentRoute = parseRouteFromLocation();
            if (currentRoute.section === 'onboarding') {
              const targetWs = profile.lastWorkspace ?? profile.preferredWorkspace ?? 'reader';
              setWorkspace(targetWs);
              navigate(targetWs === 'writer' ? 'writer-overview' : 'discover');
            } else if (!hasExplicitRouteInLocation()) {
              const preferred = profile.lastWorkspace ?? profile.preferredWorkspace ?? 'reader';
              setWorkspace(preferred);
              if (preferred === 'writer') {
                navigate('writer-overview');
              }
            }
          }
        }
      } else {
        initialSessionRedirectDoneRef.current = false;
        setCurrentUser(null);
        setFollowingIds([]);
        setBookmarkedIds([]);
        setUnreadNotificationsCount(0);
        setWalletSummary(null);
        setWorkspace('reader');
      }
      setAuthLoading(false);
      await refreshDiscover();
    });
    return () => unsubscribe();
  }, [navigate, refreshDiscover, refreshMe]);

  const finishAuthRedirect = useCallback(
    (profile: UserProfile | null) => {
      if (profile && profile.onboardingCompleted === false) {
        setReturnAfterAuth(null);
        navigate('onboarding');
        return;
      }

      if (returnAfterAuth && returnAfterAuth.section !== 'auth' && returnAfterAuth.section !== 'onboarding') {
        const target = returnAfterAuth;
        setReturnAfterAuth(null);
        if (WRITER_SECTIONS.has(target.section)) {
          setWorkspace('writer');
          updateWorkspacePreference({ lastWorkspace: 'writer' });
        }
        navigate(target.section, target.param);
        return;
      }

      const startWs = profile?.lastWorkspace ?? profile?.preferredWorkspace ?? 'reader';
      setWorkspace(startWs);
      navigate(startWs === 'writer' ? 'writer-overview' : 'discover');
    },
    [navigate, returnAfterAuth, updateWorkspacePreference],
  );

  const signInWithGoogle = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleAuthProvider);
      const profile = await refreshMe();
      await refreshDiscover();
      showToast(
        profile && profile.onboardingCompleted === false
          ? 'Welcome! Let’s set up your profile.'
          : 'Signed in successfully',
      );
      finishAuthRedirect(profile);
    } catch (err) {
      throw new Error(translateFirebaseError(err));
    }
  }, [finishAuthRedirect, refreshDiscover, refreshMe, showToast]);

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      try {
        await signInWithEmailAndPassword(auth, email.trim(), password);
        const profile = await refreshMe();
        await refreshDiscover();
        showToast(
          profile && profile.onboardingCompleted === false
            ? 'Welcome back! Let’s finish your setup.'
            : 'Signed in successfully',
        );
        finishAuthRedirect(profile);
      } catch (err) {
        throw new Error(translateFirebaseError(err));
      }
    },
    [finishAuthRedirect, refreshDiscover, refreshMe, showToast],
  );

  const signUpWithEmail = useCallback(
    async (displayName: string, email: string, password: string) => {
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (displayName.trim()) {
          await updateProfile(cred.user, { displayName: displayName.trim() });
          await cred.user.getIdToken(true);
        }
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // Non-blocking if email templates are default
        }
        const profile = await refreshMe();
        await refreshDiscover();
        showToast('Account created! Let’s personalize your experience.');
        finishAuthRedirect(profile);
      } catch (err) {
        throw new Error(translateFirebaseError(err));
      }
    },
    [finishAuthRedirect, refreshDiscover, refreshMe, showToast],
  );

  const sendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) throw new Error('Sign in first.');
    try {
      await sendEmailVerification(auth.currentUser);
      showToast('Verification email sent');
    } catch (err) {
      throw new Error(translateFirebaseError(err));
    }
  }, [showToast]);

  const sendPasswordReset = useCallback(
    async (email: string) => {
      try {
        await sendPasswordResetEmail(auth, email.trim());
        showToast('Password reset email sent');
      } catch (err) {
        throw new Error(translateFirebaseError(err));
      }
    },
    [showToast],
  );

  const signOutAccount = useCallback(async () => {
    await signOut(auth);
    initialSessionRedirectDoneRef.current = false;
    setCurrentUser(null);
    setFollowingIds([]);
    setBookmarkedIds([]);
    setUnreadNotificationsCount(0);
    setWalletSummary(null);
    setWorkspace('reader');
    showToast('Signed out');
    navigate('discover');
    await refreshDiscover();
  }, [navigate, refreshDiscover, showToast]);

  const updateCurrentUserProfile = useCallback(
    async (patch: Partial<UserProfile>): Promise<UserProfile> => {
      const data = await apiRequest<{ profile: UserProfile }>('/api/me', {
        method: 'PATCH',
        body: patch,
        requireToken: true,
      });
      setCurrentUser(data.profile);
      setWriters((prev) =>
        prev.map((w) => (w.id === data.profile.id ? data.profile : w)),
      );
      setPublications((prev) =>
        prev.map((p) =>
          p.authorId === data.profile.id ? { ...p, author: data.profile } : p,
        ),
      );
      showToast('Profile saved');
      return data.profile;
    },
    [showToast],
  );

  const saveOnboardingProgress = useCallback(
    async (patch: OnboardingSavePayload): Promise<UserProfile> => {
      const data = await apiRequest<{ profile: UserProfile }>('/api/me/onboarding', {
        method: 'PATCH',
        body: patch,
        requireToken: true,
      });
      setCurrentUser(data.profile);
      setWriters((prev) =>
        prev.map((w) => (w.id === data.profile.id ? data.profile : w)),
      );
      return data.profile;
    },
    [],
  );

  const toggleLike = useCallback(
    async (publicationId: string) => {
      if (!requireSignIn()) return null;
      const result = await apiRequest<{ liked: boolean; likesCount: number }>(
        `/api/publications/${encodeURIComponent(publicationId)}/like`,
        { method: 'POST', requireToken: true },
      );
      setPublications((prev) =>
        prev.map((p) =>
          p.id === publicationId
            ? { ...p, isLiked: result.liked, likesCount: result.likesCount }
            : p,
        ),
      );
      return result;
    },
    [requireSignIn],
  );

  const toggleBookmark = useCallback(
    async (publicationId: string) => {
      if (!requireSignIn()) return null;
      const result = await apiRequest<{ bookmarked: boolean }>(
        `/api/publications/${encodeURIComponent(publicationId)}/bookmark`,
        { method: 'POST', requireToken: true },
      );
      setBookmarkedIds((prev) =>
        result.bookmarked
          ? Array.from(new Set([publicationId, ...prev]))
          : prev.filter((id) => id !== publicationId),
      );
      setPublications((prev) =>
        prev.map((p) =>
          p.id === publicationId ? { ...p, isBookmarked: result.bookmarked } : p,
        ),
      );
      showToast(result.bookmarked ? 'Saved to your Library' : 'Removed from Saved Library');
      return result.bookmarked;
    },
    [requireSignIn, showToast],
  );

  const toggleFollow = useCallback(
    async (userId: string) => {
      if (!requireSignIn()) return null;
      const result = await apiRequest<{ following: boolean; followersCount: number }>(
        `/api/writers/${encodeURIComponent(userId)}/follow`,
        { method: 'POST', requireToken: true },
      );
      setFollowingIds((prev) =>
        result.following
          ? Array.from(new Set([...prev, userId]))
          : prev.filter((id) => id !== userId),
      );
      setWriters((prev) =>
        prev.map((w) =>
          w.id === userId ? { ...w, followersCount: result.followersCount } : w,
        ),
      );
      setCurrentUser((prev) =>
        prev
          ? {
              ...prev,
              followingCount: Math.max(0, prev.followingCount + (result.following ? 1 : -1)),
            }
          : null,
      );
      showToast(result.following ? 'Following writer' : 'Unfollowed writer');
      return result;
    },
    [requireSignIn, showToast],
  );

  const uploadImage = useCallback(
    async (file: File): Promise<string> => {
      if (!requireSignIn()) throw new Error('Sign in to upload images.');
      if (file.size > 2 * 1024 * 1024) {
        throw new Error('Please choose an image smaller than 2 MB.');
      }
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') resolve(reader.result);
          else reject(new Error('Could not read file.'));
        };
        reader.onerror = () => reject(new Error('Could not read file.'));
        reader.readAsDataURL(file);
      });

      const res = await apiRequest<{ id: string; url: string }>('/api/media', {
        method: 'POST',
        body: { dataUrl },
        requireToken: true,
      });
      return res.url;
    },
    [requireSignIn],
  );

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const setReadingPrefs = useCallback((patch: Partial<ReadingPreferences>) => {
    setReadingPrefsState((prev) => ({ ...prev, ...patch }));
  }, []);

  const value = useMemo<PlatformContextValue>(
    () => ({
      route,
      workspace,
      switchWorkspace,
      navigate,
      openPublication,
      openWriter,
      requireSignIn,
      returnAfterAuth,
      theme,
      toggleTheme,
      readingPrefs,
      setReadingPrefs,
      firebaseUser,
      authLoading,
      currentUser,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      sendVerificationEmail,
      sendPasswordReset,
      signOutAccount,
      refreshMe,
      updateCurrentUserProfile,
      saveOnboardingProgress,
      updateWorkspacePreference,
      publications,
      writers,
      publicReadingLists,
      feedLoading,
      feedError,
      refreshDiscover,
      followingIds,
      bookmarkedIds,
      unreadNotificationsCount,
      setUnreadNotificationsCount,
      walletSummary,
      refreshWalletSummary,
      toggleLike,
      toggleBookmark,
      toggleFollow,
      uploadImage,
      becomeWriter,
      toastMessage,
      showToast,
      accessDeniedMessage,
      triggerAccessDenied,
      clearAccessDenied,
    }),
    [
      route,
      workspace,
      switchWorkspace,
      navigate,
      openPublication,
      openWriter,
      requireSignIn,
      returnAfterAuth,
      theme,
      toggleTheme,
      readingPrefs,
      setReadingPrefs,
      firebaseUser,
      authLoading,
      currentUser,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      sendVerificationEmail,
      sendPasswordReset,
      signOutAccount,
      refreshMe,
      updateCurrentUserProfile,
      saveOnboardingProgress,
      updateWorkspacePreference,
      publications,
      writers,
      publicReadingLists,
      feedLoading,
      feedError,
      refreshDiscover,
      followingIds,
      bookmarkedIds,
      unreadNotificationsCount,
      walletSummary,
      refreshWalletSummary,
      toggleLike,
      toggleBookmark,
      toggleFollow,
      uploadImage,
      becomeWriter,
      toastMessage,
      showToast,
      accessDeniedMessage,
      triggerAccessDenied,
      clearAccessDenied,
    ],
  );

  return <PlatformContext.Provider value={value}>{children}</PlatformContext.Provider>;
}

export function usePlatform() {
  const ctx = useContext(PlatformContext);
  if (!ctx) {
    throw new Error('usePlatform must be used inside PlatformProvider');
  }
  return ctx;
}
