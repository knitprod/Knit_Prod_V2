import { lazy, Suspense, useEffect, useState } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import type { RaihanChatMessage } from '../shared/types.ts';
import { CommandPalette } from './components/ui/CommandPalette.tsx';
import { KpiSkeletonGrid, TableSkeleton } from './components/ui/Feedback.tsx';
import { LoginView } from './features/auth/LoginView.tsx';
import { AppShell } from './features/layout/AppShell.tsx';
import { RaihanDrawer } from './features/raihan/RaihanDrawer.tsx';
import { AuthProvider, useAuth } from './hooks/useAuth.tsx';
import { useSyncVersions } from './hooks/useSyncVersions.ts';
import { queryClient } from './lib/api.ts';
import {
  applyThemeToDom,
  loadUiPreferences,
  saveUiPreferences,
  type UiPreferences,
} from './lib/preferences.ts';

const DashboardView = lazy(() => import('./features/dashboard/DashboardView.tsx'));
const OtdFollowupView = lazy(() => import('./features/otd/OtdFollowupView.tsx'));
const KnittingStatusView = lazy(() => import('./features/knitting/KnittingStatusView.tsx'));
const InventoryView = lazy(() => import('./features/inventory/InventoryView.tsx'));
const YarnAllocationView = lazy(() => import('./features/yarnAllocation/YarnAllocationView.tsx'));
const ReportsView = lazy(() => import('./features/reports/ReportsView.tsx'));
const RaihanView = lazy(() => import('./features/raihan/RaihanView.tsx'));
const TableWorkspaceView = lazy(() => import('./features/ledger/TableWorkspaceView.tsx'));
const ProductionLedgerView = lazy(() => import('./features/ledger/ProductionLedgerView.tsx'));
const AdminServersView = lazy(() => import('./features/admin/AdminServersView.tsx'));
const AdminCommandHub = lazy(() => import('./features/adminHub/AdminCommandHub.tsx'));
const SettingsView = lazy(() => import('./features/settings/SettingsView.tsx'));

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

  // Pause-on-hidden delta sync polling while signed in
  useSyncVersions(Boolean(user));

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
        theme={prefs.theme}
        onToggleTheme={toggleTheme}
        sidebarCollapsed={prefs.sidebarCollapsed}
        onToggleSidebar={toggleSidebar}
      >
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
