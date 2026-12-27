import { useQuery } from '@tanstack/react-query';
import type { ThemeMode } from '../../lib/preferences.ts';
import { apiFetch } from '../../lib/api.ts';
import { useAuth } from '../../hooks/useAuth.tsx';

export default function SettingsView({
  theme,
  onToggleTheme,
}: {
  theme: ThemeMode;
  onToggleTheme: () => void;
}) {
  const { user } = useAuth();
  const { data } = useQuery({
    queryKey: ['settings'],
    queryFn: () =>
      apiFetch<{ settings: Record<string, string>; logoUrl: string }>('/api/settings', {
        useEtag: true,
      }),
  });

  return (
    <div className="max-w-3xl space-y-6">
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex items-center gap-4">
        <img
          src={data?.logoUrl ?? '/api/assets/brand/logo'}
          alt="Company emblem"
          referrerPolicy="no-referrer"
          className="h-14 w-14 rounded-lg border border-slate-200 dark:border-slate-700 object-contain bg-slate-50 dark:bg-slate-800 p-1"
        />
        <div>
          <h2 className="font-display text-base font-semibold">
            {data?.settings.company_name ?? 'Epyllion Knitex Ltd.'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Brand logo served separately with long-lived HTTP caching so settings payloads stay
            compact.
          </p>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <div className="text-sm font-medium">Appearance</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Saved locally as a harmless UI preference only.
            </div>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            className="rounded-md border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            {theme === 'dark' ? 'Switch to Light' : 'Switch to Dark'}
          </button>
        </div>

        <div className="p-5">
          <div className="text-sm font-medium">Active Session Profile (RAM Only)</div>
          <dl className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <dt className="text-slate-500 dark:text-slate-400">User ID</dt>
              <dd className="mt-0.5 font-mono font-medium">{user?.uid ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Role</dt>
              <dd className="mt-0.5 capitalize font-medium">{user?.role ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Assigned Units</dt>
              <dd className="mt-0.5 font-medium">
                {user && user.assignedUnits.length > 0 ? user.assignedUnits.join(', ') : 'All scoped'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Assigned Buyers</dt>
              <dd className="mt-0.5 font-medium">
                {user && user.assignedBuyers.length > 0 ? user.assignedBuyers.join(', ') : 'All scoped'}
              </dd>
            </div>
          </dl>
        </div>

        <div className="p-5 space-y-2">
          <div className="text-sm font-medium">Safeguards Active</div>
          <ul className="text-xs text-slate-600 dark:text-slate-400 space-y-1.5 list-disc pl-4">
            <li>Zero Supabase URLs, API keys, or clients shipped to the browser.</li>
            <li>All database reads, writes, exports, and logins route through server-side /api/* endpoints.</li>
            <li>Signed HttpOnly, Secure, SameSite session cookies with Origin verification.</li>
            <li>Business data stays strictly in RAM and clears automatically on logout or idle timeout.</li>
            <li>Delta sync pauses automatically whenever the browser tab is hidden.</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
