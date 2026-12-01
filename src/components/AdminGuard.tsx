import React, { useEffect } from 'react';
import {
  HandCoins,
  LayoutDashboard,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react';
import { AppShell } from './AppShell';
import { usePlatform } from '../context/PlatformContext';
import {
  AppSection,
  isAdminRole,
  isSuperAdminRole,
  ROLE_LABELS,
} from '../types/domain';

interface AdminGuardProps {
  children: React.ReactNode;
  activeSection: 'admin' | 'admin-users' | 'admin-vault' | 'admin-monetization' | 'admin-discovery';
  requireSuperAdmin?: boolean;
}

const ADMIN_TABS: {
  id: 'admin' | 'admin-vault' | 'admin-monetization' | 'admin-discovery' | 'admin-users';
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'admin', label: 'Overview', icon: LayoutDashboard },
  { id: 'admin-vault', label: 'Book Vault', icon: HandCoins },
  { id: 'admin-monetization', label: 'Finance & Wallets', icon: Wallet },
  { id: 'admin-discovery', label: 'Discovery', icon: Sparkles },
  { id: 'admin-users', label: 'Roles & Admins', icon: Users },
];

export function AdminGuard({
  children,
  activeSection,
  requireSuperAdmin = false,
}: AdminGuardProps) {
  const { currentUser, authLoading, navigate, triggerAccessDenied } = usePlatform();

  const authorized =
    Boolean(currentUser) &&
    (requireSuperAdmin ? isSuperAdminRole(currentUser?.role) : isAdminRole(currentUser?.role));

  useEffect(() => {
    if (authLoading) return;
    if (!authorized) {
      triggerAccessDenied(
        requireSuperAdmin
          ? 'Access denied: Super Administrator authority is required for this section.'
          : 'Access denied: Administrator permissions are required to view the Admin Dashboard.',
      );
      navigate(currentUser ? 'discover' : 'auth');
    }
  }, [authLoading, authorized, currentUser, navigate, requireSuperAdmin, triggerAccessDenied]);

  if (authLoading) {
    return (
      <AppShell>
        <div className="py-12 space-y-4">
          <div className="h-10 w-64 rounded-lg bg-elevated animate-pulse" />
          <div className="h-32 rounded-xl bg-elevated animate-pulse" />
          <div className="h-64 rounded-xl bg-elevated animate-pulse" />
        </div>
      </AppShell>
    );
  }

  if (!authorized || !currentUser) {
    return (
      <AppShell>
        <section className="max-w-md mx-auto py-16 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-elevated border border-hairline mx-auto flex items-center justify-center text-apricot-ink">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="font-serif text-2xl font-semibold text-ink">Access Denied</h1>
          <p className="text-sm text-secondary leading-relaxed">
            You do not have administrator permissions to access this area. Redirecting you to the
            main platform.
          </p>
          <button
            type="button"
            onClick={() => navigate('discover')}
            className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
          >
            Return to Discover
          </button>
        </section>
      </AppShell>
    );
  }

  const role = currentUser.role ?? 'admin';

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Unified Admin Dashboard Navigation Bar */}
        <div className="p-3 rounded-xl bg-card border border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {ADMIN_TABS.map((item) => {
              const Icon = item.icon;
              const isSelected = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id as AppSection)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-cta text-cta-fg'
                      : 'text-secondary hover:text-ink hover:bg-subtle/70'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 shrink-0 px-2">
            <ShieldCheck className="w-3.5 h-3.5 text-violet-ink shrink-0" />
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wide text-violet-ink">
              {ROLE_LABELS[role]}
            </span>
          </div>
        </div>

        {children}
      </div>
    </AppShell>
  );
}
