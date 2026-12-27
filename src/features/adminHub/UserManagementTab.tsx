import { Fragment, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Loader2,
  Pencil,
  Power,
  RotateCcw,
  Search,
  Shield,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  PERMISSION_TABS,
  USER_DEPARTMENTS,
  USER_PERMISSION_LEVELS,
  getInitials,
  type SanitizedUserRecord,
  type UsersHubPayload,
} from '../../../shared/adminMasterEngine.ts';
import { EmptyState, ErrorBanner, TableSkeleton } from '../../components/ui/Feedback.tsx';
import { apiFetch, queryClient } from '../../lib/api.ts';
import { UserFormModal } from './UserFormModal.tsx';

function formatRelativeDate(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function UserManagementTab({
  onToast,
}: {
  onToast: (kind: 'success' | 'error', text: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'Admin' | 'General'>('all');
  const [filterDept, setFilterDept] = useState('all');
  const [filterUnit, setFilterUnit] = useState('all');
  const [filterPermission, setFilterPermission] = useState('all');
  const [filterStatus, setFilterStatus] = useState<'all' | 'Active' | 'Inactive'>('all');

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<SanitizedUserRecord | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<SanitizedUserRecord | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['admin-hub', 'users'],
    queryFn: () => apiFetch<UsersHubPayload>('/api/admin/hub/users'),
  });

  const users = data?.users ?? [];
  const availableUnits = data?.availableUnits ?? [];
  const availableBuyers = data?.availableBuyers ?? [];
  const currentUserId = data?.permissions.currentUserId ?? '';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (filterType !== 'all' && u.userType !== filterType) return false;
      if (filterDept !== 'all' && u.department !== filterDept) return false;
      if (filterUnit !== 'all' && !u.assignedUnits.includes(filterUnit)) return false;
      if (filterPermission !== 'all' && u.permission !== filterPermission) return false;
      if (filterStatus !== 'all' && u.status !== filterStatus) return false;
      if (!q) return true;
      return (
        u.userName.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.designation.toLowerCase().includes(q) ||
        u.department.toLowerCase().includes(q) ||
        u.assignedUnits.some((unit) => unit.toLowerCase().includes(q)) ||
        u.assignedBuyers.some((buyer) => buyer.toLowerCase().includes(q))
      );
    });
  }, [users, search, filterType, filterDept, filterUnit, filterPermission, filterStatus]);

  const activeFilters: Array<{ key: string; label: string; clear: () => void }> = [];
  if (search.trim()) {
    activeFilters.push({
      key: 'search',
      label: `Search: "${search.trim()}"`,
      clear: () => setSearch(''),
    });
  }
  if (filterType !== 'all') {
    activeFilters.push({
      key: 'type',
      label: `Type: ${filterType}`,
      clear: () => setFilterType('all'),
    });
  }
  if (filterDept !== 'all') {
    activeFilters.push({
      key: 'dept',
      label: `Dept: ${filterDept}`,
      clear: () => setFilterDept('all'),
    });
  }
  if (filterUnit !== 'all') {
    activeFilters.push({
      key: 'unit',
      label: `Unit: ${filterUnit}`,
      clear: () => setFilterUnit('all'),
    });
  }
  if (filterPermission !== 'all') {
    activeFilters.push({
      key: 'perm',
      label: `Permission: ${filterPermission}`,
      clear: () => setFilterPermission('all'),
    });
  }
  if (filterStatus !== 'all') {
    activeFilters.push({
      key: 'status',
      label: `Status: ${filterStatus}`,
      clear: () => setFilterStatus('all'),
    });
  }

  const resetFilters = () => {
    setSearch('');
    setFilterType('all');
    setFilterDept('all');
    setFilterUnit('all');
    setFilterPermission('all');
    setFilterStatus('all');
  };

  const invalidateAll = async () => {
    await queryClient.invalidateQueries({ queryKey: ['admin-hub'] });
  };

  const handleToggleStatus = async (u: SanitizedUserRecord) => {
    if (u.id === currentUserId) return;
    const nextStatus = u.status === 'Active' ? 'Inactive' : 'Active';
    setBusyId(u.id);
    try {
      await apiFetch(`/api/admin/hub/users/${encodeURIComponent(u.id)}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      await invalidateAll();
      onToast('success', `${u.userName} is now ${nextStatus}.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to update status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    setBusyId(confirmDelete.id);
    try {
      await apiFetch(`/api/admin/hub/users/${encodeURIComponent(confirmDelete.id)}`, {
        method: 'DELETE',
      });
      await invalidateAll();
      onToast('success', `Removed user "${confirmDelete.userName}".`);
      setConfirmDelete(null);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to delete user.');
    } finally {
      setBusyId(null);
    }
  };

  if (isError) {
    return (
      <ErrorBanner
        message={error instanceof Error ? error.message : 'Unable to load user directory.'}
        onRetry={() => void refetch()}
      />
    );
  }

  const summary = data?.summary ?? {
    totalUsers: 0,
    activeUsers: 0,
    adminUsers: 0,
    inactiveUsers: 0,
  };

  return (
    <div className="space-y-5">
      {/* 4 Interactive KPI Filter Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <button
          type="button"
          onClick={resetFilters}
          className={`rounded-xl border px-4 py-3.5 text-left transition-colors ${
            activeFilters.length === 0
              ? 'border-blue-500 bg-blue-50/40 dark:border-blue-500/70 dark:bg-blue-500/10'
              : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
          }`}
        >
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Total Users
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums dark:text-white">
            {summary.totalUsers}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFilterStatus((s) => (s === 'Active' ? 'all' : 'Active'))}
          className={`rounded-xl border px-4 py-3.5 text-left transition-colors ${
            filterStatus === 'Active'
              ? 'border-emerald-500 bg-emerald-50/50 dark:border-emerald-500/70 dark:bg-emerald-500/10'
              : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
          }`}
        >
          <div className="text-[11px] font-medium uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            Active Users
          </div>
          <div className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
            {summary.activeUsers}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFilterType((t) => (t === 'Admin' ? 'all' : 'Admin'))}
          className={`rounded-xl border px-4 py-3.5 text-left transition-colors ${
            filterType === 'Admin'
              ? 'border-blue-500 bg-blue-50/50 dark:border-blue-500/70 dark:bg-blue-500/10'
              : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
          }`}
        >
          <div className="text-[11px] font-medium uppercase tracking-wider text-blue-700 dark:text-blue-400">
            Admin Accounts
          </div>
          <div className="mt-1 text-2xl font-bold text-blue-700 tabular-nums dark:text-blue-400">
            {summary.adminUsers}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setFilterStatus((s) => (s === 'Inactive' ? 'all' : 'Inactive'))}
          className={`rounded-xl border px-4 py-3.5 text-left transition-colors ${
            filterStatus === 'Inactive'
              ? 'border-rose-500 bg-rose-50/50 dark:border-rose-500/70 dark:bg-rose-500/10'
              : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
          }`}
        >
          <div className="text-[11px] font-medium uppercase tracking-wider text-rose-700 dark:text-rose-400">
            Inactive / Disabled
          </div>
          <div className="mt-1 text-2xl font-bold text-rose-700 tabular-nums dark:text-rose-400">
            {summary.inactiveUsers}
          </div>
        </button>
      </div>

      {/* Command Filter Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, UID, email, unit, or buyer..."
              className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50/70 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value as 'all' | 'Admin' | 'General')}
            aria-label="Filter by User Type"
            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="all">All Types</option>
            <option value="Admin">Admin</option>
            <option value="General">General</option>
          </select>

          <select
            value={filterDept}
            onChange={(e) => setFilterDept(e.target.value)}
            aria-label="Filter by Department"
            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="all">All Departments</option>
            {USER_DEPARTMENTS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            value={filterUnit}
            onChange={(e) => setFilterUnit(e.target.value)}
            aria-label="Filter by Assigned Unit"
            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="all">All Units</option>
            {availableUnits.map((unitName) => (
              <option key={unitName} value={unitName}>
                {unitName}
              </option>
            ))}
          </select>

          <select
            value={filterPermission}
            onChange={(e) => setFilterPermission(e.target.value)}
            aria-label="Filter by Permission"
            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="all">All Permissions</option>
            {USER_PERMISSION_LEVELS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as 'all' | 'Active' | 'Inactive')}
            aria-label="Filter by Status"
            className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="all">All Status</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>

          <button
            type="button"
            onClick={() => {
              setEditingUser(null);
              setModalOpen(true);
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 text-xs font-semibold text-white hover:bg-blue-600 whitespace-nowrap"
          >
            <UserPlus className="h-3.5 w-3.5" />
            Add User
          </button>
        </div>

        {/* Dismissible Active Filter Chips */}
        {activeFilters.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5 dark:border-slate-800">
            {activeFilters.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={f.clear}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                {f.label}
                <X className="h-3 w-3 text-slate-400" />
              </button>
            ))}
            <button
              type="button"
              onClick={resetFilters}
              className="ml-1 inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:underline dark:text-blue-400"
            >
              <RotateCcw className="h-3 w-3" />
              Reset Filters
            </button>
          </div>
        )}
      </div>

      {/* Directory Table with Expandable Permission Snapshot Panel */}
      {isLoading ? (
        <TableSkeleton rows={6} cols={8} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No matching users found"
          description={
            activeFilters.length > 0
              ? 'Try clearing or widening your active filters.'
              : 'Create the first account to start managing access.'
          }
          actionLabel={activeFilters.length > 0 ? 'Reset Filters' : 'Add User'}
          onAction={
            activeFilters.length > 0
              ? resetFilters
              : () => {
                  setEditingUser(null);
                  setModalOpen(true);
                }
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full min-w-[920px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-3 py-3">User Type</th>
                <th className="px-3 py-3">Designation</th>
                <th className="px-3 py-3">Department</th>
                <th className="px-3 py-3">Access Scope</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Last Updated</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((u) => {
                const isExpanded = expandedId === u.id;
                const isSelf = u.id === currentUserId;
                const grantedTabs = PERMISSION_TABS.filter((t) => {
                  const lvl = u.tabPermissions[t.id];
                  return lvl === 'Full Access' || lvl === 'View Only';
                });

                return (
                  <Fragment key={u.id}>
                    <tr
                      className={`transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40 ${
                        isExpanded ? 'bg-blue-50/30 dark:bg-blue-500/5' : ''
                      }`}
                    >
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => setExpandedId(isExpanded ? null : u.id)}
                          className="flex items-center gap-2.5 text-left"
                        >
                          {isExpanded ? (
                            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          )}
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-[11px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                            {getInitials(u.userName)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                              <span className="truncate">{u.userName}</span>
                              {isSelf && (
                                <span className="text-[10px] font-medium text-blue-600 dark:text-blue-400">
                                  (You)
                                </span>
                              )}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              {u.uid}
                            </div>
                          </div>
                        </button>
                      </td>

                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                            u.userType === 'Admin'
                              ? 'text-blue-700 dark:text-blue-400'
                              : 'text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {u.userType === 'Admin' && <Shield className="h-3 w-3" />}
                          {u.isSuperAdmin ? 'Super Admin' : u.userType}
                        </span>
                      </td>

                      <td className="px-3 py-3 text-slate-700 dark:text-slate-300">
                        {u.designation || '—'}
                      </td>

                      <td className="px-3 py-3 text-slate-700 dark:text-slate-300">
                        {u.department || '—'}
                      </td>

                      <td className="px-3 py-3">
                        <div className="font-medium text-slate-800 tabular-nums dark:text-slate-200">
                          {u.assignedUnits.length > 0
                            ? `${u.assignedUnits.length} unit${u.assignedUnits.length === 1 ? '' : 's'}`
                            : 'All units'}
                          {' · '}
                          {u.assignedBuyers.length > 0
                            ? `${u.assignedBuyers.length} buyer${u.assignedBuyers.length === 1 ? '' : 's'}`
                            : 'All buyers'}
                        </div>
                        <div className="text-[10px] text-slate-500 tabular-nums">
                          {u.permission} · {grantedTabs.length}/{PERMISSION_TABS.length} tabs
                        </div>
                      </td>

                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${
                            u.status === 'Active'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              u.status === 'Active' ? 'bg-emerald-500' : 'bg-rose-500'
                            }`}
                          />
                          {u.status}
                        </span>
                      </td>

                      <td className="px-3 py-3 tabular-nums text-slate-500 dark:text-slate-400">
                        {formatRelativeDate(u.updatedAt)}
                      </td>

                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingUser(u);
                              setModalOpen(true);
                            }}
                            aria-label={`Edit ${u.userName}`}
                            title="Edit user & reset password"
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-600 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>

                          <button
                            type="button"
                            disabled={isSelf || busyId === u.id}
                            onClick={() => void handleToggleStatus(u)}
                            aria-label={u.status === 'Active' ? `Deactivate ${u.userName}` : `Activate ${u.userName}`}
                            title={
                              isSelf
                                ? 'Cannot deactivate your own account'
                                : u.status === 'Active'
                                ? 'Deactivate user'
                                : 'Activate user'
                            }
                            className="rounded-md p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-600 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-amber-950/40"
                          >
                            {busyId === u.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Power className="h-3.5 w-3.5" />
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={isSelf}
                            onClick={() => setConfirmDelete(u)}
                            aria-label={`Delete ${u.userName}`}
                            title={isSelf ? 'Cannot delete your own account' : 'Delete user'}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-rose-950/40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>

                    {/* Expandable Permission Snapshot Panel */}
                    {isExpanded && (
                      <tr className="bg-slate-50/70 dark:bg-slate-800/30">
                        <td colSpan={8} className="px-6 py-4">
                          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                            <div>
                              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                Assigned Factory Units & Buyers
                              </div>
                              <div className="mt-2 space-y-2 text-xs">
                                <div>
                                  <span className="font-medium text-slate-600 dark:text-slate-400">
                                    Units:{' '}
                                  </span>
                                  <span className="text-slate-900 dark:text-slate-100">
                                    {u.assignedUnits.length > 0
                                      ? u.assignedUnits.join(', ')
                                      : 'All Factory Units'}
                                  </span>
                                </div>
                                <div>
                                  <span className="font-medium text-slate-600 dark:text-slate-400">
                                    Buyers:{' '}
                                  </span>
                                  <span className="text-slate-900 dark:text-slate-100">
                                    {u.assignedBuyers.length > 0
                                      ? u.assignedBuyers.join(', ')
                                      : 'All Buyers'}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div>
                              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                Contact & Security Metadata
                              </div>
                              <div className="mt-2 space-y-1 text-xs text-slate-700 dark:text-slate-300">
                                <div>Email: {u.email || '—'}</div>
                                <div>Phone: {u.phone || '—'}</div>
                                <div>Last Login: {formatRelativeDate(u.lastLogin)}</div>
                                <div>
                                  Password Reset Required:{' '}
                                  {u.forcePasswordReset ? 'Yes' : 'No'} · 2FA:{' '}
                                  {u.twoFactorEnabled ? 'Enabled' : 'Off'}
                                </div>
                              </div>
                            </div>

                            <div>
                              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                Granted Module Tabs ({grantedTabs.length})
                              </div>
                              <div className="mt-2 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                                {grantedTabs.length > 0 ? (
                                  grantedTabs.map((t) => {
                                    const lvl = u.tabPermissions[t.id];
                                    return (
                                      <span
                                        key={t.id}
                                        className={`rounded border px-2 py-0.5 text-[10px] font-medium ${
                                          lvl === 'Full Access'
                                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                                            : 'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300'
                                        }`}
                                      >
                                        {t.label} · {lvl === 'Full Access' ? 'RW' : 'R'}
                                      </span>
                                    );
                                  })
                                ) : (
                                  <span className="text-xs text-slate-500">
                                    No individual module tabs granted.
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <UserFormModal
        open={modalOpen}
        user={editingUser}
        allUsers={users}
        availableUnits={availableUnits}
        availableBuyers={availableBuyers}
        currentUserId={currentUserId}
        onClose={() => setModalOpen(false)}
        onSaved={(msg) => {
          void invalidateAll();
          onToast('success', msg);
        }}
      />

      {/* Confirm Delete Modal */}
      {confirmDelete && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          onClick={() => busyId !== confirmDelete.id && setConfirmDelete(null)}
        >
          <div
            className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  Delete User Account?
                </h4>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  Permanently remove <strong>{confirmDelete.userName}</strong> (
                  <span className="font-mono">{confirmDelete.uid}</span>)? They will immediately
                  lose access.
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={busyId === confirmDelete.id}
                onClick={() => setConfirmDelete(null)}
                className="h-9 rounded-lg border border-slate-300 px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === confirmDelete.id}
                onClick={() => void handleDelete()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-60"
              >
                {busyId === confirmDelete.id && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Delete User
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
