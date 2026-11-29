import React from 'react';
import {
  BarChart3,
  Bell,
  BookMarked,
  BookOpen,
  Compass,
  Feather,
  FileEdit,
  FileText,
  Home,
  LayoutDashboard,
  Library,
  LogIn,
  MessageSquare,
  Moon,
  PenLine,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  User,
  Users,
  Wallet,
} from 'lucide-react';
import { usePlatform } from '../context/PlatformContext';
import { AppSection } from '../types/domain';
import { Avatar } from './Avatar';
import { BrandMark } from './BrandMark';

interface AppShellProps {
  children: React.ReactNode;
  rightSidebar?: React.ReactNode;
  fullWidthContent?: boolean;
}

interface NavItem {
  id: AppSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const READER_NAV: NavItem[] = [
  { id: 'discover', label: 'Discover', icon: Home },
  { id: 'following', label: 'Following', icon: Users },
  { id: 'explore', label: 'Explore', icon: Compass },
  { id: 'search', label: 'Search', icon: Search },
  { id: 'library', label: 'Library', icon: BookMarked },
  { id: 'community', label: 'Community', icon: MessageSquare },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'profile', label: 'Profile', icon: User },
];

const WRITER_NAV: NavItem[] = [
  { id: 'writer-overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'writer-publications', label: 'My Publications', icon: FileText },
  { id: 'writer-drafts', label: 'Drafts', icon: FileEdit },
  { id: 'writer-books', label: 'Books & Chapters', icon: Library },
  { id: 'write', label: 'Publishing Workspace', icon: PenLine },
  { id: 'writer-analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'writer-earnings', label: 'Earnings', icon: Wallet },
  { id: 'profile', label: 'Profile', icon: User },
];

const MOBILE_READER_NAV: NavItem[] = [
  { id: 'discover', label: 'Discover', icon: Home },
  { id: 'community', label: 'Community', icon: MessageSquare },
  { id: 'explore', label: 'Explore', icon: Compass },
  { id: 'library', label: 'Library', icon: BookMarked },
  { id: 'notifications', label: 'Activity', icon: Bell },
];

const MOBILE_WRITER_NAV: NavItem[] = [
  { id: 'writer-overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'writer-publications', label: 'Works', icon: FileText },
  { id: 'writer-drafts', label: 'Drafts', icon: FileEdit },
  { id: 'writer-books', label: 'Books', icon: Library },
  { id: 'write', label: 'Write', icon: PenLine },
];

export function AppShell({
  children,
  rightSidebar,
  fullWidthContent = false,
}: AppShellProps) {
  const {
    route,
    workspace,
    switchWorkspace,
    navigate,
    theme,
    toggleTheme,
    currentUser,
    authLoading,
    unreadNotificationsCount,
    toastMessage,
  } = usePlatform();

  const isWriterMode = workspace === 'writer';
  const primaryNav = isWriterMode ? WRITER_NAV : READER_NAV;
  const mobileNav = isWriterMode ? MOBILE_WRITER_NAV : MOBILE_READER_NAV;

  const isActive = (id: AppSection) => route.section === id;

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      {/* Mobile Top Bar (compact 52px with Workspace Switcher) */}
      <header className="md:hidden sticky top-0 z-30 h-[52px] px-3 bg-canvas/95 backdrop-blur-md border-b border-hairline flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <BrandMark
            compact
            onClick={() => navigate(isWriterMode ? 'writer-overview' : 'discover')}
          />
          <div
            role="group"
            aria-label="Switch workspace"
            className="inline-flex items-center p-0.5 rounded-lg bg-elevated border border-hairline shrink-0"
          >
            <button
              type="button"
              onClick={() => switchWorkspace('reader')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                !isWriterMode
                  ? 'bg-highlight text-ink shadow-2xs'
                  : 'text-secondary hover:text-ink'
              }`}
            >
              Reading
            </button>
            <button
              type="button"
              onClick={() => switchWorkspace('writer')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                isWriterMode
                  ? 'bg-cta text-cta-fg shadow-2xs'
                  : 'text-secondary hover:text-ink'
              }`}
            >
              Writing
            </button>
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {!isWriterMode && (
            <button
              type="button"
              onClick={() => navigate('search')}
              aria-label="Search publications"
              className="min-h-[42px] min-w-[38px] inline-flex items-center justify-center text-secondary hover:text-ink transition-colors cursor-pointer"
            >
              <Search className="w-[17px] h-[17px]" />
            </button>
          )}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            className="min-h-[42px] min-w-[38px] inline-flex items-center justify-center text-secondary hover:text-ink transition-colors cursor-pointer"
          >
            {theme === 'light' ? (
              <Moon className="w-[17px] h-[17px]" />
            ) : (
              <Sun className="w-[17px] h-[17px]" />
            )}
          </button>
          {currentUser ? (
            <button
              type="button"
              onClick={() => navigate('profile')}
              aria-label="Open your profile"
              className="min-h-[42px] min-w-[38px] inline-flex items-center justify-center cursor-pointer"
            >
              <Avatar user={currentUser} size="sm" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate('auth')}
              className="px-3 py-1.5 rounded-md bg-cta text-cta-fg text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              Sign in
            </button>
          )}
        </div>
      </header>

      <div className="flex-1 w-full max-w-[1440px] mx-auto flex">
        {/* Desktop & Tablet Left Persistent Navigation */}
        <aside
          className={`hidden md:flex flex-col justify-between sticky top-0 h-screen md:w-[78px] lg:w-[254px] shrink-0 border-r border-hairline px-3 lg:px-5 py-5 overflow-y-auto transition-colors ${
            isWriterMode ? 'bg-card' : 'bg-canvas'
          }`}
        >
          <div>
            {/* Brand Wordmark */}
            <div className="px-1.5 pb-4">
              <div className="hidden lg:block">
                <BrandMark
                  onClick={() => navigate(isWriterMode ? 'writer-overview' : 'discover')}
                />
              </div>
              <div className="lg:hidden flex justify-center">
                <BrandMark
                  compact
                  onClick={() => navigate(isWriterMode ? 'writer-overview' : 'discover')}
                />
              </div>
            </div>

            {/* Dual-Workspace Switcher (Desktop Full + Tablet Compact) */}
            <div className="pb-5 mb-4 border-b border-hairline">
              <div
                role="group"
                aria-label="Workspace switcher"
                className="hidden lg:grid grid-cols-2 gap-1 p-1 rounded-lg bg-elevated border border-hairline"
              >
                <button
                  type="button"
                  onClick={() => switchWorkspace('reader')}
                  aria-pressed={!isWriterMode}
                  className={`min-h-[36px] px-2.5 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                    !isWriterMode
                      ? 'bg-highlight text-ink shadow-2xs'
                      : 'text-secondary hover:text-ink'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5 shrink-0" />
                  <span>Reading</span>
                </button>
                <button
                  type="button"
                  onClick={() => switchWorkspace('writer')}
                  aria-pressed={isWriterMode}
                  className={`min-h-[36px] px-2.5 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                    isWriterMode
                      ? 'bg-cta text-cta-fg shadow-2xs'
                      : 'text-secondary hover:text-ink'
                  }`}
                >
                  <Feather className="w-3.5 h-3.5 shrink-0" />
                  <span>Writing</span>
                </button>
              </div>

              {/* Tablet Rail Compact Switcher */}
              <div className="lg:hidden flex flex-col gap-1 items-center">
                <button
                  type="button"
                  onClick={() => switchWorkspace('reader')}
                  title="Reading workspace"
                  aria-label="Switch to Reading workspace"
                  className={`w-10 h-9 rounded-lg inline-flex items-center justify-center transition-colors cursor-pointer ${
                    !isWriterMode
                      ? 'bg-highlight text-ink'
                      : 'text-secondary hover:text-ink hover:bg-subtle/70'
                  }`}
                >
                  <BookOpen className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => switchWorkspace('writer')}
                  title="Writing workspace"
                  aria-label="Switch to Writing workspace"
                  className={`w-10 h-9 rounded-lg inline-flex items-center justify-center transition-colors cursor-pointer ${
                    isWriterMode
                      ? 'bg-cta text-cta-fg'
                      : 'text-secondary hover:text-ink hover:bg-subtle/70'
                  }`}
                >
                  <Feather className="w-4 h-4" />
                </button>
              </div>

              <div className="hidden lg:flex items-center justify-between px-1.5 pt-3 text-[11px] text-muted">
                <span>{isWriterMode ? 'Writer Workspace' : 'Reader Workspace'}</span>
                {isWriterMode && (
                  <button
                    type="button"
                    onClick={() => navigate('notifications')}
                    className="inline-flex items-center gap-1 text-secondary hover:text-ink cursor-pointer"
                    title="View notifications"
                  >
                    <Bell className="w-3 h-3" />
                    {unreadNotificationsCount > 0 && (
                      <span className="font-mono font-semibold text-violet-ink tabular-nums">
                        {unreadNotificationsCount}
                      </span>
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* Workspace-Specific Primary Navigation */}
            <nav
              aria-label={isWriterMode ? 'Writer workspace navigation' : 'Reader workspace navigation'}
              className="space-y-1"
            >
              {primaryNav.map((item) => {
                const Icon = item.icon;
                const active = isActive(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`w-full min-h-[40px] px-3 rounded-lg flex items-center justify-center lg:justify-between gap-3 text-sm transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? isWriterMode
                          ? 'bg-cta text-cta-fg font-semibold'
                          : 'bg-highlight text-ink font-semibold'
                        : 'text-secondary hover:text-ink hover:bg-subtle/70 font-medium'
                    }`}
                    title={item.label}
                  >
                    <span className="inline-flex items-center gap-3 min-w-0">
                      <Icon className="w-[17px] h-[17px] shrink-0" />
                      <span className="hidden lg:inline truncate">{item.label}</span>
                    </span>
                    {item.id === 'notifications' && unreadNotificationsCount > 0 && (
                      <span className="hidden lg:inline font-mono text-xs tabular-nums text-violet-ink font-semibold">
                        {unreadNotificationsCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Primary Workspace Action */}
            <div className="mt-5 pt-4 border-t border-hairline">
              {isWriterMode ? (
                <button
                  type="button"
                  onClick={() => navigate('write', 'new')}
                  className="w-full min-h-[40px] px-3 lg:px-4 rounded-lg bg-cta text-cta-fg text-xs font-semibold inline-flex items-center justify-center gap-2 hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap"
                  title="New Publication"
                >
                  <PenLine className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden lg:inline">New Publication</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => switchWorkspace('writer', 'write', 'new')}
                  className="w-full min-h-[40px] px-3 lg:px-4 rounded-lg border border-border-strong bg-elevated text-ink text-xs font-semibold inline-flex items-center justify-center gap-2 hover:bg-subtle transition-colors cursor-pointer whitespace-nowrap"
                  title="Start writing"
                >
                  <PenLine className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden lg:inline">Start Writing</span>
                </button>
              )}
            </div>
          </div>

          {/* Unified Account Footer */}
          <div className="space-y-1.5 pt-4 mt-4 border-t border-hairline">
            <button
              type="button"
              onClick={toggleTheme}
              className="w-full min-h-[36px] px-3 rounded-lg flex items-center justify-center lg:justify-start gap-3 text-xs font-medium text-secondary hover:text-ink hover:bg-subtle/70 transition-colors cursor-pointer whitespace-nowrap"
              title={theme === 'light' ? 'Dark Theme' : 'Light Theme'}
            >
              {theme === 'light' ? (
                <>
                  <Moon className="w-4 h-4 shrink-0" />
                  <span className="hidden lg:inline">Dark theme</span>
                </>
              ) : (
                <>
                  <Sun className="w-4 h-4 shrink-0" />
                  <span className="hidden lg:inline">Light theme</span>
                </>
              )}
            </button>

            {currentUser ? (
              <>
                {currentUser.role === 'admin' && (
                  <button
                    type="button"
                    onClick={() => navigate('admin-monetization')}
                    className={`w-full min-h-[36px] px-3 rounded-lg flex items-center justify-center lg:justify-start gap-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      isActive('admin-monetization')
                        ? 'bg-highlight text-ink font-semibold'
                        : 'text-secondary hover:text-ink hover:bg-subtle/70'
                    }`}
                    title="Admin Monetization & Payments"
                  >
                    <ShieldCheck className="w-4 h-4 shrink-0 text-violet-ink" />
                    <span className="hidden lg:inline">Admin Finance</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => navigate('settings')}
                  className={`w-full min-h-[36px] px-3 rounded-lg flex items-center justify-center lg:justify-start gap-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    isActive('settings')
                      ? 'bg-highlight text-ink font-semibold'
                      : 'text-secondary hover:text-ink hover:bg-subtle/70'
                  }`}
                  title="Account settings"
                >
                  <Settings className="w-4 h-4 shrink-0" />
                  <span className="hidden lg:inline">Settings</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('profile')}
                  className="w-full px-2 py-2 rounded-lg flex items-center justify-center lg:justify-start gap-2.5 hover:bg-subtle/70 transition-colors cursor-pointer text-left"
                >
                  <Avatar user={currentUser} size="sm" />
                  <div className="hidden lg:block min-w-0">
                    <div className="text-xs font-semibold text-ink truncate">
                      {currentUser.displayName}
                    </div>
                    <div className="text-[11px] text-muted truncate">@{currentUser.handle}</div>
                  </div>
                </button>
              </>
            ) : (
              !authLoading && (
                <button
                  type="button"
                  onClick={() => navigate('auth')}
                  className="w-full min-h-[40px] px-3 rounded-lg border border-border-strong flex items-center justify-center lg:justify-start gap-2.5 text-xs font-semibold text-ink hover:bg-subtle transition-colors cursor-pointer whitespace-nowrap"
                >
                  <LogIn className="w-4 h-4 shrink-0" />
                  <span className="hidden lg:inline">Sign in / Register</span>
                </button>
              )
            )}
          </div>
        </aside>

        {/* Central Content Area */}
        <main className="flex-1 min-w-0 pb-20 md:pb-12">
          <div
            className={
              fullWidthContent
                ? 'w-full'
                : 'max-w-[960px] mx-auto px-4 sm:px-8 py-6 sm:py-8'
            }
          >
            {children}
          </div>
        </main>

        {/* Optional Contextual Right Sidebar (Desktop XL) */}
        {rightSidebar && (
          <aside className="hidden xl:block w-[312px] shrink-0 border-l border-hairline bg-canvas px-6 py-8">
            <div className="sticky top-8 space-y-8">{rightSidebar}</div>
          </aside>
        )}
      </div>

      {/* Mobile Bottom Navigation (Workspace-Aware) */}
      <nav
        aria-label={isWriterMode ? 'Mobile writer navigation' : 'Mobile reader navigation'}
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-[56px] bg-canvas/95 backdrop-blur-md border-t border-hairline grid grid-cols-5 items-center"
      >
        {mobileNav.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.id)}
              className={`h-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer relative ${
                active ? 'text-ink font-semibold' : 'text-muted hover:text-ink'
              }`}
            >
              <Icon className="w-[18px] h-[18px]" />
              <span>{item.label}</span>
              {item.id === 'notifications' && unreadNotificationsCount > 0 && (
                <span className="absolute top-1.5 right-4 font-mono text-[10px] font-semibold text-violet-ink">
                  {unreadNotificationsCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Lightweight Toast Feedback */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-16 md:bottom-6 right-4 md:right-6 z-50 px-4 py-2.5 rounded-lg bg-deep-teal text-cloud dark:bg-fresh-mint dark:text-deep-teal text-xs font-medium shadow-md"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
