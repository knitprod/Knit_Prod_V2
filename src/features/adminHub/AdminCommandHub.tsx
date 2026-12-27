import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Factory, ShoppingBag, Users, X, XCircle } from 'lucide-react';
import type { AdminHubTab } from '../../../shared/adminMasterEngine.ts';
import { useAuth } from '../../hooks/useAuth.tsx';
import { BuyersTab } from './BuyersTab.tsx';
import { FactoryUnitsTab } from './FactoryUnitsTab.tsx';
import { UserManagementTab } from './UserManagementTab.tsx';

interface ToastState {
  id: number;
  kind: 'success' | 'error';
  text: string;
}

export default function AdminCommandHub({
  initialTab = 'units',
  onTabChange,
}: {
  initialTab?: AdminHubTab;
  onTabChange?: (tab: AdminHubTab) => void;
}) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const resolvedInitial: AdminHubTab =
    initialTab === 'users' && !isAdmin ? 'units' : initialTab;

  const [activeTab, setActiveTab] = useState<AdminHubTab>(resolvedInitial);
  const [toast, setToast] = useState<ToastState | null>(null);

  useEffect(() => {
    setActiveTab(initialTab === 'users' && !isAdmin ? 'units' : initialTab);
  }, [initialTab, isAdmin]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(t);
  }, [toast]);

  const handleToast = useCallback((kind: 'success' | 'error', text: string) => {
    setToast({ id: Date.now(), kind, text });
  }, []);

  const handleSelectTab = (tab: AdminHubTab) => {
    setActiveTab(tab);
    onTabChange?.(tab);
  };

  const tabs: Array<{ id: AdminHubTab; label: string; icon: typeof Factory }> = [
    { id: 'units', label: 'Factory Units', icon: Factory },
    { id: 'buyers', label: 'Buyers', icon: ShoppingBag },
    ...(isAdmin ? [{ id: 'users' as const, label: 'User Management', icon: Users }] : []),
  ];

  return (
    <div className="space-y-5">
      {/* Crisp Editorial Workspace Header */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-4 dark:border-slate-800 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-widest text-slate-500 dark:text-slate-400">
            System Administration & Master Data
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Admin Command Hub
          </h1>
        </div>

        {/* Horizontal Segmented Workspace Tabs */}
        <div
          role="tablist"
          aria-label="Admin Master Data Sections"
          className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-900"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => handleSelectTab(tab.id)}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-all ${
                  active
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Inline Toast Notification */}
      {toast && (
        <div
          role={toast.kind === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs font-medium ${
            toast.kind === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.kind === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <XCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{toast.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="rounded p-0.5 hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Active Workspace */}
      {activeTab === 'units' && <FactoryUnitsTab onToast={handleToast} />}
      {activeTab === 'buyers' && <BuyersTab onToast={handleToast} />}
      {activeTab === 'users' && isAdmin && <UserManagementTab onToast={handleToast} />}
    </div>
  );
}
