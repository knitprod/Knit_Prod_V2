import { Component, lazy, Suspense, useEffect, useState, type ComponentType, type ErrorInfo, type ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import type { RaihanChatMessage } from '../shared/types.ts';
import { CommandPalette } from './components/ui/CommandPalette.tsx';
import { KpiSkeletonGrid, TableSkeleton } from './components/ui/Feedback.tsx';
import { LoginView } from './features/auth/LoginView.tsx';
import { AppShell } from './features/layout/AppShell.tsx';
import { RaihanDrawer } from './features/raihan/RaihanDrawer.tsx';
import { AuthProvider, useAuth } from './hooks/useAuth.tsx';
import { useBackgroundPrewarm } from './hooks/useBackgroundPrewarm.ts';
import { useSyncVersions } from './hooks/useSyncVersions.ts';
import { queryClient } from './lib/api.ts';
import {
  applyThemeToDom,
  loadUiPreferences,
  saveUiPreferences,
  type UiPreferences,
} from './lib/preferences.ts';

function isDynamicImportError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /failed to fetch dynamically imported module|importing a module script failed|loading chunk|loading css chunk/i.test(
    msg
  );
}

function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
  moduleKey: string
) {
  return lazy(async () => {
    try {
      const mod = await factory();
      try {
        window.sessionStorage.removeItem(`chunk-retry:${moduleKey}`);
      } catch {
        // ignore storage restrictions
      }
      return mod;
    } catch (firstErr) {
      if (!isDynamicImportError(firstErr)) throw firstErr;
      await new Promise((r) => window.setTimeout(r, 350));
      try {
        return await factory();
      } catch (secondErr) {
        try {
          const flag = `chunk-retry:${moduleKey}`;
          if (!window.sessionStorage.getItem(flag)) {
            window.sessionStorage.setItem(flag, '1');
            window.location.reload();
            return new Promise<{ default: T }>(() => {});
          }
        } catch {
          // fall through to ErrorBoundary
        }
        throw secondErr;
      }
    }
  });
}

class ModuleErrorBoundary extends Component<
  { resetKey: string; children: ReactNode },
  { hasError: boolean; message: string }
> {
  state = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error) {
    return {
      hasError: true,
      message: error?.message || 'Unable to load this section.',
    };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Handled via inline recovery UI
  }

  componentDidUpdate(prevProps: { resetKey: string }) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false, message: '' });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] p-6 text-center space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            This module needs a quick refresh
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isDynamicImportError(this.state.message)
              ? 'The app was recently updated. Reloading will pull the latest version.'
              : this.state.message}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center justify-center rounded-md bg-blue-900 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 px-4 py-2 text-xs font-semibold text-white transition-colors"
          >
            Reload App
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const DashboardView = lazyWithRetry(() => import('./features/dashboard/DashboardView.tsx'), 'dashboard');
const OtdFollowupView = lazyWithRetry(() => import('./features/otd/OtdFollowupView.tsx'), 'otd');
const KnittingStatusView = lazyWithRetry(() => import('./features/knitting/KnittingStatusView.tsx'), 'knitting');
const InventoryView = lazyWithRetry(() => import('./features/inventory/InventoryView.tsx'), 'inventory');
const YarnAllocationView = lazyWithRetry(() => import('./features/yarnAllocation/YarnAllocationView.tsx'), 'yarn_alloc');
const ReportsView = lazyWithRetry(() => import('./features/reports/ReportsView.tsx'), 'reports');
const RaihanView = lazyWithRetry(() => import('./features/raihan/RaihanView.tsx'), 'raihan');
const TableWorkspaceView = lazyWithRetry(() => import('./features/ledger/TableWorkspaceView.tsx'), 'ledger');
const ProductionLedgerView = lazyWithRetry(() => import('./features/ledger/ProductionLedgerView.tsx'), 'prod_ledger');
const AdminServersView = lazyWithRetry(() => import('./features/admin/AdminServersView.tsx'), 'admin_servers');
const AdminCommandHub = lazyWithRetry(() => import('./features/adminHub/AdminCommandHub.tsx'), 'admin_hub');
const SettingsView = lazyWithRetry(() => import('./features/settings/SettingsView.tsx'), 'settings');

function WorkspaceRouter({
  prefs,
  onUpdatePrefs,
}: {
  prefs: UiPreferences;
  onUpdatePrefs: (next: UiPreferences) => void;
}) {
  const { user, loading, canAccessTab } = useAuth();
  const [activeTab, setActiveTab] = useState('dashboard');
  const [tableSearchSeed, setTableSearchSeed] = useState<string | undefined>(undefined);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [raihanOpen, setRaihanOpen] = useState(false);
  const [raihanMessages, setRaihanMessages] = useState<RaihanChatMessage[]>([]);

  // Pause-on-hidden delta sync polling + manual Sync All controller while signed in
  const { syncAll, isSyncing, cooldownLeftSec, syncFeedback } = useSyncVersions(Boolean(user));

  // Gentle, idle-time RAM-only pre-warm for permitted lightweight summary views
  useBackgroundPrewarm(Boolean(user), canAccessTab);

  // Clear all RAM-only chat state immediately when user logs out / session expires
  useEffect(() => {
    if (!user) {
      setRaihanOpen(false);
      setRaihanMessages([]);
      setPaletteOpen(false);
      setActiveTab('dashboard');
      setTableSearchSeed(undefined);
    }
  }, [user]);

  // Global Ctrl+K (quick jump) & Ctrl+J (Raihan AI drawer) shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!user) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        setRaihanOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [user]);

  const toggleTheme = () => {
    const nextTheme = prefs.theme === 'dark' ? 'light' : 'dark';
    applyThemeToDom(nextTheme);
    onUpdatePrefs({ ...prefs, theme: nextTheme });
  };

  const toggleSidebar = () => {
    onUpdatePrefs({ ...prefs, sidebarCollapsed: !prefs.sidebarCollapsed });
  };

  const handleNavigate = (tabId: string, searchQuery?: string) => {
    if (!canAccessTab(tabId)) return;
    setTableSearchSeed(searchQuery);
    setActiveTab(tabId);
  };

  const handleSaveWidths = (tableKey: string, widths: Record<string, number>) => {
    onUpdatePrefs({
      ...prefs,
      columnWidths: { ...prefs.columnWidths, [tableKey]: widths },
    });
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f4f6f9] dark:bg-[#080c14] p-8">
        <div className="w-full max-w-4xl space-y-6">
          <KpiSkeletonGrid />
          <TableSkeleton rows={6} cols={5} />
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginView theme={prefs.theme} onToggleTheme={toggleTheme} />;
  }

  const renderContent = () => {
    if (activeTab === 'dashboard') {
      return <DashboardView mode="overview" onNavigate={(tab) => handleNavigate(tab)} />;
    }
    if (activeTab === 'floor_dashboard') {
      return <DashboardView mode="floor" onNavigate={(tab) => handleNavigate(tab)} />;
    }
    if (activeTab === 'management_dashboard') {
      return <DashboardView mode="management" onNavigate={(tab) => handleNavigate(tab)} />;
    }
    if (activeTab === 'reports') {
      return <ReportsView />;
    }
    if (activeTab === 'production_ledger') {
      return <ProductionLedgerView initialUnit={tableSearchSeed} />;
    }
    if (activeTab === 'order_plans') {
      return (
        <OtdFollowupView
          initialSearch={tableSearchSeed}
          savedWidths={prefs.columnWidths.order_plans}
          onSaveWidths={handleSaveWidths}
        />
      );
    }
    if (activeTab === 'knitting_orders') {
      return (
        <KnittingStatusView
          initialTab="running"
          initialSearch={tableSearchSeed}
          onTabChange={(t) =>
            setActiveTab(t === 'pmc' ? 'textile_close_pmc' : 'knitting_orders')
          }
        />
      );
    }
    if (activeTab === 'textile_close_pmc') {
      return (
        <KnittingStatusView
          initialTab="pmc"
          initialSearch={tableSearchSeed}
          onTabChange={(t) =>
            setActiveTab(t === 'pmc' ? 'textile_close_pmc' : 'knitting_orders')
          }
        />
      );
    }
    if (activeTab === 'grey_stock_summary') {
      return (
        <InventoryView
          initialTab="fabric"
          initialSearch={tableSearchSeed}
          onTabChange={(t) =>
            setActiveTab(t === 'yarn' ? 'grey_yarn_stock' : 'grey_stock_summary')
          }
        />
      );
    }
    if (activeTab === 'grey_yarn_stock') {
      return (
        <InventoryView
          initialTab="yarn"
          initialSearch={tableSearchSeed}
          onTabChange={(t) =>
            setActiveTab(t === 'yarn' ? 'grey_yarn_stock' : 'grey_stock_summary')
          }
        />
      );
    }
    if (activeTab === 'yarn_allocations') {
      return <YarnAllocationView initialSearch={tableSearchSeed} />;
    }
    if (activeTab === 'raihan') {
      return (
        <RaihanView
          activeTab={activeTab}
          messages={raihanMessages}
          onMessagesChange={setRaihanMessages}
        />
      );
    }
    if (activeTab === 'factory_units') {
      return (
        <AdminCommandHub
          initialTab="units"
          onTabChange={(t) =>
            setActiveTab(
              t === 'buyers' ? 'buyers' : t === 'users' ? 'user_management' : 'factory_units'
            )
          }
        />
      );
    }
    if (activeTab === 'buyers') {
      return (
        <AdminCommandHub
          initialTab="buyers"
          onTabChange={(t) =>
            setActiveTab(
              t === 'buyers' ? 'buyers' : t === 'users' ? 'user_management' : 'factory_units'
            )
          }
        />
      );
    }
    if (activeTab === 'user_management') {
      return (
        <AdminCommandHub
          initialTab="users"
          onTabChange={(t) =>
            setActiveTab(
              t === 'buyers' ? 'buyers' : t === 'users' ? 'user_management' : 'factory_units'
            )
          }
        />
      );
    }
    if (activeTab === 'database_status') {
      return <AdminServersView section="servers" />;
    }
    if (activeTab === 'sql_commands') {
      return <AdminServersView section="sql" />;
    }
    if (activeTab === 'admin_servers') {
      return <AdminServersView section="all" />;
    }
    if (activeTab === 'settings') {
      return <SettingsView theme={prefs.theme} onToggleTheme={toggleTheme} />;
    }
    return (
      <TableWorkspaceView
        moduleId={activeTab}
        initialSearch={tableSearchSeed}
        savedWidths={prefs.columnWidths[activeTab]}
        onSaveWidths={handleSaveWidths}
      />
    );
  };

  return (
    <>
      <AppShell
        activeTab={activeTab}
        onSelectTab={(id) => handleNavigate(id)}
        onOpenSearch={() => setPaletteOpen(true)}
        onOpenRaihan={() => setRaihanOpen(true)}
        onSyncAll={() => void syncAll()}
        syncingAll={isSyncing}
        syncCooldownSec={cooldownLeftSec}
        syncFeedback={syncFeedback}
        theme={prefs.theme}
        onToggleTheme={toggleTheme}
        sidebarCollapsed={prefs.sidebarCollapsed}
        onToggleSidebar={toggleSidebar}
      >
        <ModuleErrorBoundary resetKey={activeTab}>
          <Suspense
            fallback={
              <div className="space-y-4">
                <KpiSkeletonGrid />
                <TableSkeleton rows={8} cols={5} />
              </div>
            }
          >
            {renderContent()}
          </Suspense>
        </ModuleErrorBoundary>
      </AppShell>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onNavigate={handleNavigate}
      />

      <RaihanDrawer
        open={raihanOpen}
        onClose={() => setRaihanOpen(false)}
        activeTab={activeTab}
        messages={raihanMessages}
        onMessagesChange={setRaihanMessages}
      />
    </>
  );
}

export default function App() {
  const [prefs, setPrefs] = useState<UiPreferences>(() => {
    const loaded = loadUiPreferences();
    applyThemeToDom(loaded.theme);
    return loaded;
  });

  const handleUpdatePrefs = (next: UiPreferences) => {
    setPrefs(next);
    saveUiPreferences(next);
  };

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <WorkspaceRouter prefs={prefs} onUpdatePrefs={handleUpdatePrefs} />
      </AuthProvider>
    </QueryClientProvider>
  );
}
