import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  HandCoins,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { AdminGuard } from '../components/AdminGuard';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import {
  AdminOverviewData,
  AdminUserDirectoryItem,
  isAdminRole,
  isSuperAdminRole,
  ROLE_LABELS,
  RoleAuditLogItem,
  UserRole,
} from '../types/domain';

interface AdminDashboardPageProps {
  initialView?: 'overview' | 'users';
}

const ROLE_OPTIONS: UserRole[] = ['reader', 'writer', 'admin', 'super_admin'];

export function AdminDashboardPage({ initialView = 'overview' }: AdminDashboardPageProps) {
  const { currentUser, authLoading, navigate, showToast, refreshMe } = usePlatform();

  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [directory, setDirectory] = useState<AdminUserDirectoryItem[]>([]);
  const [roleLogs, setRoleLogs] = useState<RoleAuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // User filter & role assignment state
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [editingUid, setEditingUid] = useState<string | null>(null);
  const [pendingRole, setPendingRole] = useState<UserRole>('reader');
  const [roleReason, setRoleReason] = useState('');
  const [savingRole, setSavingRole] = useState(false);

  const viewerIsAdmin = isAdminRole(currentUser?.role);
  const viewerIsSuperAdmin = isSuperAdminRole(currentUser?.role);

  const loadData = useCallback(async () => {
    if (!currentUser || !viewerIsAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (query.trim()) qs.set('q', query.trim());
      if (roleFilter !== 'all') qs.set('role', roleFilter);
      const qsStr = qs.toString() ? `?${qs.toString()}` : '';

      const [ov, dir] = await Promise.all([
        apiRequest<AdminOverviewData>('/api/admin/overview', { requireToken: true }),
        apiRequest<{ users: AdminUserDirectoryItem[]; roleAuditLogs: RoleAuditLogItem[] }>(
          `/api/admin/users${qsStr}`,
          { requireToken: true },
        ),
      ]);
      setOverview(ov);
      setDirectory(dir.users);
      setRoleLogs(dir.roleAuditLogs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin dashboard.');
    } finally {
      setLoading(false);
    }
  }, [currentUser, query, roleFilter, viewerIsAdmin]);

  useEffect(() => {
    if (!authLoading && viewerIsAdmin) {
      loadData();
    }
  }, [authLoading, loadData, viewerIsAdmin]);

  const handleAssignRole = async (e: React.FormEvent, user: AdminUserDirectoryItem) => {
    e.preventDefault();
    if (!viewerIsSuperAdmin) return;
    if (roleReason.trim().length < 4) {
      showToast('Please enter a brief audit reason (at least 4 characters).');
      return;
    }
    setSavingRole(true);
    try {
      await apiRequest(`/api/admin/users/${encodeURIComponent(user.uid)}/role`, {
        method: 'PATCH',
        requireToken: true,
        body: {
          role: pendingRole,
          reason: roleReason.trim(),
        },
      });
      showToast(`Updated @${user.handle} to ${ROLE_LABELS[pendingRole]}`);
      setEditingUid(null);
      setRoleReason('');
      await Promise.all([loadData(), refreshMe()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update user role.');
    } finally {
      setSavingRole(false);
    }
  };

  const activeNav = initialView === 'users' ? 'admin-users' : 'admin';

  return (
    <AdminGuard activeSection={activeNav}>
      <div className="space-y-7">
        {/* Header */}
        <header className="pb-5 border-b border-hairline flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-violet-ink">
              Platform Governance · Role-Based Access Control
            </div>
            <h1 className="font-serif text-3xl font-semibold tracking-tight text-ink">
              {initialView === 'users'
                ? 'User Roles & Administrator Access'
                : 'Admin Dashboard'}
            </h1>
            <p className="text-sm text-secondary">
              {initialView === 'users'
                ? 'Manage Reader, Writer, Admin, and Super Admin privileges with an immutable server-side audit trail.'
                : 'Central administrative command center for Book Vault review, monetization, discovery, and role governance.'}
            </p>
          </div>
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="px-3.5 py-2 rounded-lg border border-border-strong text-xs font-semibold text-ink hover:bg-subtle inline-flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </header>

        {error && (
          <div className="p-4 rounded-xl bg-elevated border border-apricot/60 text-xs text-ink">
            {error}
          </div>
        )}

        {loading && !overview ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-24 rounded-xl bg-elevated animate-pulse" />
              ))}
            </div>
            <div className="h-64 rounded-xl bg-elevated animate-pulse" />
          </div>
        ) : (
          overview && (
            <>
              {/* Overview KPIs & Quick Jump Cards (shown on Overview) */}
              {initialView === 'overview' && (
                <section className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {/* Book Vault Pending Review Priority Card */}
                    <button
                      type="button"
                      onClick={() => navigate('admin-vault')}
                      className="p-5 rounded-xl bg-card border border-border-strong hover:bg-subtle/40 text-left space-y-3 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-2 text-xs font-semibold text-violet-ink">
                          <HandCoins className="w-4 h-4" />
                          <span>Book Vault → Pending Review</span>
                        </span>
                        <ArrowRight className="w-4 h-4 text-muted" />
                      </div>
                      <div className="font-mono text-3xl font-semibold text-ink tabular-nums">
                        {overview.bookVault.pendingReview}
                      </div>
                      <div className="text-xs text-secondary leading-relaxed">
                        {overview.bookVault.revisionRequested} revision requested ·{' '}
                        {overview.bookVault.published} live · {overview.bookVault.rejected} rejected
                      </div>
                    </button>

                    {/* Finance & Wallets Card */}
                    <button
                      type="button"
                      onClick={() => navigate('admin-monetization')}
                      className="p-5 rounded-xl bg-card border border-hairline hover:border-border-strong text-left space-y-3 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-2 text-xs font-semibold text-deep-teal dark:text-fresh-mint">
                          <Wallet className="w-4 h-4" />
                          <span>Finance, Wallets &amp; Payouts</span>
                        </span>
                        <ArrowRight className="w-4 h-4 text-muted" />
                      </div>
                      <div className="font-mono text-3xl font-semibold text-ink tabular-nums">
                        {overview.finance.walletsCount}
                      </div>
                      <div className="text-xs text-secondary leading-relaxed">
                        {overview.finance.totalTokensOutstanding} Book Tokens outstanding ·{' '}
                        {overview.finance.pendingPayouts} payouts pending
                      </div>
                    </button>

                    {/* Discovery & Editorial Card */}
                    <button
                      type="button"
                      onClick={() => navigate('admin-discovery')}
                      className="p-5 rounded-xl bg-card border border-hairline hover:border-border-strong text-left space-y-3 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-2 text-xs font-semibold text-ink">
                          <Sparkles className="w-4 h-4 text-violet-ink" />
                          <span>Discovery &amp; Moderation</span>
                        </span>
                        <ArrowRight className="w-4 h-4 text-muted" />
                      </div>
                      <div className="font-mono text-3xl font-semibold text-ink tabular-nums">
                        {overview.bookVault.openReports}
                      </div>
                      <div className="text-xs text-secondary leading-relaxed">
                        Open campaign reports · Curated collections &amp; editorial controls
                      </div>
                    </button>
                  </div>

                  {/* Role Distribution Strip */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    {[
                      { label: 'Total Accounts', val: overview.usersByRole.total },
                      { label: 'Super Admins', val: overview.usersByRole.super_admin },
                      { label: 'Admins', val: overview.usersByRole.admin },
                      { label: 'Writers', val: overview.usersByRole.writer },
                      { label: 'Readers', val: overview.usersByRole.reader },
                    ].map((s) => (
                      <div key={s.label} className="p-3.5 rounded-xl bg-card border border-hairline">
                        <div className="text-[11px] text-muted">{s.label}</div>
                        <div className="mt-1 font-mono text-2xl font-semibold text-ink tabular-nums">
                          {s.val}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* User & Role Management Section */}
              <section className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="font-serif text-xl font-semibold text-ink flex items-center gap-2">
                      <Users className="w-4 h-4 text-violet-ink" />
                      <span>User Accounts &amp; Role Permissions</span>
                    </h2>
                    <p className="text-xs text-secondary mt-0.5">
                      {viewerIsSuperAdmin
                        ? 'As Super Admin, you can assign or revoke Reader, Writer, Admin, and Super Admin roles.'
                        : 'Read-only directory. Only an authorized Super Admin can assign or revoke administrative roles.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Search name, @handle, email..."
                        className="pl-8 pr-3 py-1.5 rounded-lg bg-card border border-hairline text-xs text-ink w-52"
                      />
                    </div>
                    <select
                      aria-label="Filter by role"
                      value={roleFilter}
                      onChange={(e) => setRoleFilter(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg bg-card border border-hairline text-xs text-ink"
                    >
                      <option value="all">All roles</option>
                      <option value="super_admin">Super Admin</option>
                      <option value="admin">Admin</option>
                      <option value="writer">Writer</option>
                      <option value="reader">Reader</option>
                    </select>
                  </div>
                </div>

                {!viewerIsSuperAdmin && (
                  <div className="p-3.5 rounded-xl bg-elevated border border-hairline text-xs text-secondary flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-violet-ink shrink-0" />
                    <span>
                      Administrative role management is locked to <strong>Super Admin</strong>{' '}
                      accounts to prevent unauthorized privilege escalation.
                    </span>
                  </div>
                )}

                <div className="overflow-x-auto rounded-xl border border-hairline bg-card">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-elevated/70 border-b border-hairline text-muted font-mono text-[11px] uppercase">
                      <tr>
                        <th className="py-3 px-4">Account</th>
                        <th className="py-3 px-3">Role</th>
                        <th className="py-3 px-3 text-right">Works / Vault</th>
                        <th className="py-3 px-3">Joined</th>
                        {viewerIsSuperAdmin && (
                          <th className="py-3 px-4 text-right">Role Governance</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline">
                      {directory.length === 0 ? (
                        <tr>
                          <td
                            colSpan={viewerIsSuperAdmin ? 5 : 4}
                            className="py-8 text-center text-secondary"
                          >
                            No accounts match this filter.
                          </td>
                        </tr>
                      ) : (
                        directory.map((u) => {
                          const isEditing = editingUid === u.uid;
                          return (
                            <tr key={u.uid} className="align-top">
                              <td className="py-3 px-4">
                                <div className="font-semibold text-ink">
                                  {u.displayName}{' '}
                                  {u.uid === currentUser?.id && (
                                    <span className="text-[10px] font-mono text-violet-ink">
                                      (You)
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-muted">
                                  @{u.handle} · {u.email}
                                </div>
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                <span
                                  className={`px-2 py-0.5 rounded border font-mono text-[11px] font-semibold ${
                                    u.role === 'super_admin'
                                      ? 'bg-highlight border-border-strong text-violet-ink'
                                      : u.role === 'admin'
                                        ? 'bg-elevated border-violet-ink/40 text-violet-ink'
                                        : u.role === 'writer'
                                          ? 'bg-elevated border-hairline text-deep-teal dark:text-fresh-mint'
                                          : 'bg-canvas border-hairline text-secondary'
                                  }`}
                                >
                                  {ROLE_LABELS[u.role]}
                                </span>
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums text-secondary">
                                {u.publicationsCount} pub · {u.campaignsCount} vault
                              </td>
                              <td className="py-3 px-3 text-muted whitespace-nowrap">
                                {u.createdAt}
                              </td>
                              {viewerIsSuperAdmin && (
                                <td className="py-3 px-4 text-right">
                                  {!isEditing ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingUid(u.uid);
                                        setPendingRole(u.role);
                                        setRoleReason('');
                                      }}
                                      className="px-2.5 py-1 rounded border border-border-strong text-[11px] font-semibold text-ink hover:bg-subtle cursor-pointer"
                                    >
                                      Change Role
                                    </button>
                                  ) : (
                                    <form
                                      onSubmit={(e) => handleAssignRole(e, u)}
                                      className="space-y-2 text-left min-w-[230px] p-2.5 rounded-lg bg-elevated border border-hairline"
                                    >
                                      <select
                                        value={pendingRole}
                                        onChange={(e) =>
                                          setPendingRole(e.target.value as UserRole)
                                        }
                                        className="w-full px-2.5 py-1.5 rounded bg-canvas border border-hairline text-xs text-ink"
                                      >
                                        {ROLE_OPTIONS.map((r) => (
                                          <option key={r} value={r}>
                                            {ROLE_LABELS[r]}
                                          </option>
                                        ))}
                                      </select>
                                      <input
                                        type="text"
                                        required
                                        minLength={4}
                                        value={roleReason}
                                        onChange={(e) => setRoleReason(e.target.value)}
                                        placeholder="Audit reason (required)..."
                                        className="w-full px-2.5 py-1.5 rounded bg-canvas border border-hairline text-xs text-ink"
                                      />
                                      <div className="flex items-center justify-end gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() => setEditingUid(null)}
                                          className="px-2.5 py-1 rounded border border-hairline text-[11px] text-secondary cursor-pointer"
                                        >
                                          Cancel
                                        </button>
                                        <button
                                          type="submit"
                                          disabled={savingRole || pendingRole === u.role}
                                          className="px-2.5 py-1 rounded bg-cta text-cta-fg text-[11px] font-semibold disabled:opacity-50 cursor-pointer"
                                        >
                                          {savingRole ? 'Saving...' : 'Apply'}
                                        </button>
                                      </div>
                                    </form>
                                  )}
                                </td>
                              )}
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Immutable Role Audit Log */}
              <section className="space-y-3">
                <h2 className="font-serif text-xl font-semibold text-ink flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-deep-teal dark:text-fresh-mint" />
                  <span>Role Assignment Audit History</span>
                </h2>
                {roleLogs.length === 0 ? (
                  <div className="p-6 rounded-xl bg-card border border-hairline text-xs text-secondary">
                    No role assignments recorded yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-hairline bg-card">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-elevated/70 border-b border-hairline text-muted font-mono text-[11px] uppercase">
                        <tr>
                          <th className="py-2.5 px-4">Target User</th>
                          <th className="py-2.5 px-3">Role Change</th>
                          <th className="py-2.5 px-3">Authorized By</th>
                          <th className="py-2.5 px-3">Reason</th>
                          <th className="py-2.5 px-4 text-right">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-hairline">
                        {roleLogs.map((log) => (
                          <tr key={log.id}>
                            <td className="py-2.5 px-4">
                              <div className="font-medium text-ink">{log.targetName}</div>
                              <div className="text-[11px] text-muted">{log.targetEmail}</div>
                            </td>
                            <td className="py-2.5 px-3 font-mono text-[11px] whitespace-nowrap">
                              <span className="text-muted">{log.previousRole}</span>
                              <span className="mx-1.5">→</span>
                              <span className="font-semibold text-violet-ink">{log.newRole}</span>
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="text-ink">{log.actorName}</div>
                              <div className="text-[10px] font-mono text-muted">
                                {log.actorEmail} ({log.actorRole})
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-secondary max-w-[260px]">
                              {log.reason}
                            </td>
                            <td className="py-2.5 px-4 text-right text-muted whitespace-nowrap">
                              {log.createdAt}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )
        )}
      </div>
    </AdminGuard>
  );
}
