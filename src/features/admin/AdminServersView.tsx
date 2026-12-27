import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Copy, Download } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { DatabaseStatusConsole } from './DatabaseStatusConsole.tsx';

export default function AdminServersView({
  section = 'all',
}: {
  section?: 'all' | 'servers' | 'users' | 'sql';
} = {}) {
  const showServers = section === 'all' || section === 'servers';
  const showUsers = section === 'all' || section === 'users';
  const showSql = section === 'all' || section === 'sql';
  const [copiedSql, setCopiedSql] = useState(false);
  const [userForm, setUserForm] = useState({
    uid: '',
    fullName: '',
    role: 'operator',
    password: '',
    assignedUnits: '',
    assignedBuyers: '',
  });
  const [userMsg, setUserMsg] = useState<string | null>(null);
  const sqlQuery = useQuery({
    queryKey: ['admin', 'sql-script'],
    queryFn: () => apiFetch<{ filename: string; sql: string }>('/api/admin/sql-script'),
    enabled: showSql,
  });

  const userMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          uid: userForm.uid.trim(),
          fullName: userForm.fullName.trim(),
          role: userForm.role,
          isActive: true,
          password: userForm.password || undefined,
          assignedUnits: userForm.assignedUnits
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          assignedBuyers: userForm.assignedBuyers
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          tabPermissions: [],
        }),
      }),
    onSuccess: () => {
      setUserMsg('User saved with scrypt password hashing.');
      setUserForm({ uid: '', fullName: '', role: 'operator', password: '', assignedUnits: '', assignedBuyers: '' });
    },
    onError: (err) => setUserMsg(err instanceof Error ? err.message : 'Unable to save user.'),
  });

  const downloadSql = () => {
    if (!sqlQuery.data) return;
    const blob = new Blob([sqlQuery.data.sql], { type: 'text/sql;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = sqlQuery.data.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Dual-Supabase Status & 13-Table Status Console V2 */}
      {showServers && <DatabaseStatusConsole />}

      {/* User Account Upsert (scrypt) */}
      {showUsers && (
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div>
          <h3 className="font-display text-sm font-semibold">Manage Operator & Admin Account</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Passwords are always hashed server-side using scrypt with a random per-user salt.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <input
            type="text"
            placeholder="User ID (UID)"
            value={userForm.uid}
            onChange={(e) => setUserForm((p) => ({ ...p, uid: e.target.value }))}
            className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          />
          <input
            type="text"
            placeholder="Full Name"
            value={userForm.fullName}
            onChange={(e) => setUserForm((p) => ({ ...p, fullName: e.target.value }))}
            className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          />
          <select
            value={userForm.role}
            onChange={(e) => setUserForm((p) => ({ ...p, role: e.target.value }))}
            className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          >
            <option value="viewer">Viewer</option>
            <option value="operator">Operator</option>
            <option value="manager">Manager</option>
            <option value="admin">Admin</option>
          </select>
          <input
            type="password"
            placeholder="New password (min 8 chars)"
            value={userForm.password}
            onChange={(e) => setUserForm((p) => ({ ...p, password: e.target.value }))}
            className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          />
          <input
            type="text"
            placeholder="Assigned units (comma-separated)"
            value={userForm.assignedUnits}
            onChange={(e) => setUserForm((p) => ({ ...p, assignedUnits: e.target.value }))}
            className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          />
          <input
            type="text"
            placeholder="Assigned buyers (comma-separated)"
            value={userForm.assignedBuyers}
            onChange={(e) => setUserForm((p) => ({ ...p, assignedBuyers: e.target.value }))}
            className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
          />
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-slate-500">{userMsg ?? ''}</span>
          <button
            type="button"
            disabled={userMutation.isPending || !userForm.uid || !userForm.fullName}
            onClick={() => userMutation.mutate()}
            className="rounded-md bg-blue-900 dark:bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 dark:hover:bg-blue-500 disabled:opacity-50"
          >
            Save User
          </button>
        </div>
      </div>
      )}

      {/* Safe Non-Destructive RLS & Index SQL Script */}
      {showSql && (
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-semibold">
              Non-Destructive RLS & Index SQL Script
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Enables Row Level Security, revokes anon access, and adds safe indexes + KPI RPC
              without dropping or modifying existing rows.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                if (!sqlQuery.data) return;
                void navigator.clipboard.writeText(sqlQuery.data.sql);
                setCopiedSql(true);
                window.setTimeout(() => setCopiedSql(false), 1800);
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Copy className="h-3.5 w-3.5" />
              {copiedSql ? 'Copied' : 'Copy SQL'}
            </button>
            <button
              type="button"
              onClick={downloadSql}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-900 dark:bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 dark:hover:bg-blue-500"
            >
              <Download className="h-3.5 w-3.5" />
              Download .sql
            </button>
          </div>
        </div>
        <pre className="max-h-72 overflow-auto rounded-md bg-slate-950 p-4 text-[11px] font-mono leading-relaxed text-slate-200">
          {sqlQuery.data?.sql ?? 'Loading SQL script...'}
        </pre>
      </div>
      )}
    </div>
  );
}
