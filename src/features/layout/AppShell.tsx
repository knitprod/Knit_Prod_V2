import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Database,
  Layers,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Moon,
  Package,
  RefreshCw,
  Search,
  Settings,
  Sun,
  Terminal,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth.tsx';
import type { SyncFeedbackState } from '../../hooks/useSyncVersions.ts';
import type { ThemeMode } from '../../lib/preferences.ts';

interface NavLeaf {
  type: 'item';
  id: string;
  label: string;
  icon: typeof LayoutDashboard;
  adminOnly?: boolean;
}

interface NavSubmenu {
  type: 'submenu';
  key: string;
  label: string;
  icon: typeof ClipboardList;
  items: NavLeaf[];
}

type NavEntry = NavLeaf | NavSubmenu;

interface NavGroup {
  key: string;
  label: string;
  restricted?: boolean;
  items: NavEntry[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    key: 'overview',
    label: 'Overview',
    items: [
      { type: 'item', id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { type: 'item', id: 'raihan', label: 'Raihan AI', icon: BarChart3 },
    ],
  },
  {
    key: 'production',
    label: 'Production',
    items: [
      { type: 'item', id: 'production_ledger', label: 'Production Ledger', icon: BookOpen },
      { type: 'item', id: 'order_plans', label: 'Order Plans', icon: Layers },
      {
        type: 'submenu',
        key: 'knitting_status',
        label: 'Knitting Status',
        icon: ClipboardList,
        items: [
          { type: 'item', id: 'knitting_orders', label: 'Running Orders', icon: ClipboardList },
          { type: 'item', id: 'textile_close_pmc', label: 'Textile Close PMC Status', icon: Activity },
        ],
      },
    ],
  },
  {
    key: 'inventory',
    label: 'Inventory',
    items: [
      { type: 'item', id: 'grey_stock_summary', label: 'Grey Fabric Stock', icon: Database },
      { type: 'item', id: 'grey_yarn_stock', label: 'Grey Yarn Stock', icon: Layers },
      { type: 'item', id: 'yarn_allocations', label: 'Yarn Allocation', icon: Package },
    ],
  },
  {
    key: 'settings',
    label: 'Settings',
    items: [
      { type: 'item', id: 'factory_units', label: 'Factory Units', icon: Building2 },
      { type: 'item', id: 'buyers', label: 'Buyers', icon: Users },
      { type: 'item', id: 'user_management', label: 'User Management', icon: Users, adminOnly: true },
    ],
  },
  {
    key: 'restricted',
    label: 'Restricted',
    restricted: true,
    items: [
      { type: 'item', id: 'database_status', label: 'Database Status', icon: Database, adminOnly: true },
      { type: 'item', id: 'sql_commands', label: 'SQL Commands', icon: Terminal, adminOnly: true },
    ],
  },
];

function groupContainsTab(group: NavGroup, tabId: string): boolean {
  for (const entry of group.items) {
    if (entry.type === 'item' && entry.id === tabId) return true;
    if (entry.type === 'submenu' && entry.items.some((s) => s.id === tabId)) return true;
  }
  return false;
}

export function AppShell({
  activeTab,
  onSelectTab,
  onOpenSearch,
  onOpenRaihan,
  onSyncAll,
  syncingAll = false,
  syncCooldownSec = 0,
  syncFeedback = 'idle',
  theme,
  onToggleTheme,
  children,
}: {
  activeTab: string;
  onSelectTab: (id: string) => void;
  onOpenSearch: () => void;
  onOpenRaihan: () => void;
  onSyncAll?: () => void;
  syncingAll?: boolean;
  syncCooldownSec?: number;
  syncFeedback?: SyncFeedbackState;
  theme: ThemeMode;
  onToggleTheme: () => void;
  sidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
  children: ReactNode;
}) {
  const { user, health, logout, canAccessTab } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [openSubmenu, setOpenSubmenu] = useState<string | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [clock, setClock] = useState(() =>
    new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
  );
  const navRef = useRef<HTMLDivElement | null>(null);
  const profileRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => {
      setClock(new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }));
    }, 30000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (navRef.current && !navRef.current.contains(target)) {
        setOpenMenu(null);
        setOpenSubmenu(null);
      }
      if (profileRef.current && !profileRef.current.contains(target)) {
        setProfileOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
        setOpenSubmenu(null);
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const canSeeLeaf = (leaf: NavLeaf) => {
    if (leaf.adminOnly && user?.role !== 'admin') return false;
    return canAccessTab(leaf.id);
  };

  const visibleGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items
      .map((entry) => {
        if (entry.type === 'item') return canSeeLeaf(entry) ? entry : null;
        const allowedSub = entry.items.filter(canSeeLeaf);
        return allowedSub.length > 0 ? { ...entry, items: allowedSub } : null;
      })
      .filter((x): x is NavEntry => x !== null),
  })).filter((g) => g.items.length > 0);

  const pickTab = (id: string) => {
    onSelectTab(id);
    setOpenMenu(null);
    setOpenSubmenu(null);
    setMobileOpen(false);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#f4f6f9] dark:bg-[#080c14] text-slate-900 dark:text-slate-100">
      {/* Slim Full-Width Top Navigation Bar */}
      <header className="sticky top-0 z-30 h-14 flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0f1623]/95 backdrop-blur px-4 sm:px-6 no-print">
        <div className="flex items-center gap-4 min-w-0">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation menu"
            className="lg:hidden inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 shrink-0"
          >
            <Menu className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => pickTab('dashboard')}
            className="flex items-center gap-2.5 shrink-0 whitespace-nowrap"
          >
            <img
              src="/api/assets/brand/logo"
              alt="Epyllion Knitex company logo"
              referrerPolicy="no-referrer"
              className="h-8 w-auto object-contain shrink-0"
            />
            <span className="font-display text-[15px] font-semibold tracking-tight text-blue-950 dark:text-white hidden sm:inline">
              Epyllion Knitex
            </span>
          </button>

          {/* Desktop Horizontal Menu & Submenu Bar */}
          <nav
            ref={navRef}
            aria-label="Primary navigation"
            className="hidden lg:flex items-center gap-1"
          >
            {visibleGroups.map((group) => {
              const isOpen = openMenu === group.key;
              const isActiveGroup = groupContainsTab(group, activeTab);
              return (
                <div
                  key={group.key}
                  className="relative"
                  onMouseEnter={() => setOpenMenu(group.key)}
                  onMouseLeave={() => {
                    setOpenMenu(null);
                    setOpenSubmenu(null);
                  }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (group.items.length === 1 && group.items[0].type === 'item') {
                        pickTab(group.items[0].id);
                      } else {
                        setOpenMenu(isOpen ? null : group.key);
                      }
                    }}
                    aria-expanded={isOpen}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors whitespace-nowrap ${
                      isActiveGroup
                        ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-900 dark:text-blue-300 font-semibold'
                        : group.restricted
                        ? 'text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/80'
                    }`}
                  >
                    {group.restricted && <Lock className="h-3.5 w-3.5 shrink-0" />}
                    {group.label}
                    <ChevronDown
                      className={`h-3.5 w-3.5 opacity-60 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {isOpen && (
                    <div className="absolute left-0 top-full pt-1.5 z-40">
                      <div className="min-w-[220px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1623] p-1.5 shadow-xl">
                        {group.items.map((entry) => {
                          if (entry.type === 'item') {
                            const Icon = entry.icon;
                            const isActive = activeTab === entry.id;
                            return (
                              <button
                                key={entry.id}
                                type="button"
                                onClick={() => pickTab(entry.id)}
                                className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-left transition-colors whitespace-nowrap ${
                                  isActive
                                    ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-900 dark:text-blue-300 font-semibold'
                                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/80'
                                }`}
                              >
                                <Icon className="h-4 w-4 shrink-0 opacity-80" />
                                <span>{entry.label}</span>
                              </button>
                            );
                          }

                          const SubIcon = entry.icon;
                          const subActive = entry.items.some((s) => s.id === activeTab);
                          const subOpen = openSubmenu === entry.key;
                          return (
                            <div
                              key={entry.key}
                              className="relative"
                              onMouseEnter={() => setOpenSubmenu(entry.key)}
                              onMouseLeave={() => setOpenSubmenu(null)}
                            >
                              <button
                                type="button"
                                onClick={() => setOpenSubmenu(subOpen ? null : entry.key)}
                                className={`flex w-full items-center justify-between gap-2.5 rounded-lg px-3 py-2 text-[13px] text-left transition-colors whitespace-nowrap ${
                                  subActive
                                    ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-900 dark:text-blue-300 font-semibold'
                                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/80'
                                }`}
                              >
                                <span className="inline-flex items-center gap-2.5">
                                  <SubIcon className="h-4 w-4 shrink-0 opacity-80" />
                                  {entry.label}
                                </span>
                                <ChevronRight className="h-3.5 w-3.5 opacity-60" />
                              </button>

                              {subOpen && (
                                <div className="absolute left-full top-0 pl-1.5 z-50">
                                  <div className="min-w-[220px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1623] p-1.5 shadow-xl">
                                    {entry.items.map((sub) => {
                                      const LeafIcon = sub.icon;
                                      const leafActive = activeTab === sub.id;
                                      return (
                                        <button
                                          key={sub.id}
                                          type="button"
                                          onClick={() => pickTab(sub.id)}
                                          className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-left transition-colors whitespace-nowrap ${
                                            leafActive
                                              ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-900 dark:text-blue-300 font-semibold'
                                              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/80'
                                          }`}
                                        >
                                          <LeafIcon className="h-4 w-4 shrink-0 opacity-80" />
                                          <span>{sub.label}</span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </nav>
        </div>

        {/* Right Header Utilities */}
        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden xl:inline-flex items-center gap-1.5 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 pr-1">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                health?.dbConnected ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
              aria-hidden="true"
            />
            {health?.dbConnected ? 'Synced' : 'Standby'} · {clock}
          </span>

          {onSyncAll && (
            <button
              type="button"
              onClick={onSyncAll}
              disabled={syncingAll || syncCooldownSec > 0}
              aria-label="Sync all modules"
              title={
                syncingAll
                  ? 'Refreshing live data...'
                  : syncCooldownSec > 0
                  ? `Recently synced — wait ${syncCooldownSec}s before syncing again`
                  : 'Refresh live data across modules'
              }
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap disabled:cursor-not-allowed ${
                syncFeedback === 'synced'
                  ? 'border-emerald-200 dark:border-emerald-800/80 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                  : syncFeedback === 'error'
                  ? 'border-rose-200 dark:border-rose-800/80 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-65'
              }`}
            >
              {syncFeedback === 'synced' && !syncingAll ? (
                <Check className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <RefreshCw
                  className={`h-3.5 w-3.5 shrink-0 ${syncingAll ? 'animate-spin' : ''}`}
                />
              )}
              <span className="hidden sm:inline tabular-nums">
                {syncingAll
                  ? 'Syncing…'
                  : syncFeedback === 'synced'
                  ? 'Synced'
                  : syncFeedback === 'error'
                  ? 'Retry'
                  : syncCooldownSec > 0
                  ? `Sync (${syncCooldownSec}s)`
                  : 'Sync All'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSearch}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-2.5 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Search className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Search</span>
            <span className="hidden 2xl:inline font-mono text-[11px] text-slate-400 ml-0.5">
              Ctrl+K
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenRaihan}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-900 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 px-2.5 py-1.5 text-xs font-medium text-white transition-colors whitespace-nowrap"
          >
            <img
              src="/assets/aistudio/Gemini_Generated_Image_3bdb4c9e.jpeg"
              alt="Raihan AI"
              referrerPolicy="no-referrer"
              className="h-4 w-4 rounded-full object-cover"
            />
            <span className="hidden sm:inline">Ask Raihan</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          {/* User Profile & Sign Out Dropdown */}
          {user && (
            <div ref={profileRef} className="relative">
              <button
                type="button"
                onClick={() => setProfileOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                title={user.fullName}
              >
                <span className="h-6 w-6 rounded-full bg-blue-900/10 dark:bg-blue-500/20 text-blue-900 dark:text-blue-300 flex items-center justify-center font-display text-[11px] font-bold">
                  {(user.fullName || user.uid).charAt(0).toUpperCase()}
                </span>
                <span className="hidden md:inline max-w-[120px] truncate font-medium text-slate-800 dark:text-slate-200">
                  {user.fullName}
                </span>
                <ChevronDown className="h-3 w-3 opacity-60" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 top-full mt-1.5 min-w-[210px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1623] p-2 shadow-xl z-40">
                  <div className="px-2.5 py-2 border-b border-slate-100 dark:border-slate-800 mb-1">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {user.fullName}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {user.uid} · {user.role}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      pickTab('settings');
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Settings className="h-3.5 w-3.5" />
                    Preferences
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      void logout();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign out
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex bg-slate-950/50 backdrop-blur-[1px]"
          onClick={() => setMobileOpen(false)}
        >
          <aside
            className="w-72 max-w-[85vw] flex flex-col bg-white dark:bg-[#0f1623] border-r border-slate-200 dark:border-slate-800 h-full"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-14 flex items-center justify-between px-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="/api/assets/brand/logo"
                  alt="Epyllion Knitex company logo"
                  referrerPolicy="no-referrer"
                  className="h-7 w-auto object-contain shrink-0"
                />
                <span className="font-display text-[15px] font-semibold truncate">
                  Epyllion Knitex
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Mobile navigation">
              {visibleGroups.map((group) => (
                <div key={group.key}>
                  <div className="px-2.5 mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    {group.restricted && <Lock className="h-3 w-3 text-amber-600" />}
                    {group.label}
                  </div>
                  <div className="space-y-0.5">
                    {group.items.map((entry) => {
                      if (entry.type === 'item') {
                        const Icon = entry.icon;
                        const isActive = activeTab === entry.id;
                        return (
                          <button
                            key={entry.id}
                            type="button"
                            onClick={() => pickTab(entry.id)}
                            className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] ${
                              isActive
                                ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-900 dark:text-blue-300 font-semibold'
                                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <Icon className="h-4 w-4 shrink-0" />
                            <span>{entry.label}</span>
                          </button>
                        );
                      }
                      const SubIcon = entry.icon;
                      return (
                        <div key={entry.key} className="space-y-0.5">
                          <div className="flex items-center gap-2.5 px-2.5 py-1.5 text-[12px] font-semibold text-slate-500 dark:text-slate-400">
                            <SubIcon className="h-4 w-4 shrink-0" />
                            <span>{entry.label}</span>
                          </div>
                          <div className="pl-6 space-y-0.5">
                            {entry.items.map((sub) => {
                              const LeafIcon = sub.icon;
                              const isActive = activeTab === sub.id;
                              return (
                                <button
                                  key={sub.id}
                                  type="button"
                                  onClick={() => pickTab(sub.id)}
                                  className={`flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] ${
                                    isActive
                                      ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-900 dark:text-blue-300 font-semibold'
                                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                                  }`}
                                >
                                  <LeafIcon className="h-3.5 w-3.5 shrink-0" />
                                  <span>{sub.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>
            <div className="border-t border-slate-200 dark:border-slate-800 p-3">
              <button
                type="button"
                onClick={() => void logout()}
                className="flex w-full items-center justify-center gap-2 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Full-Width Workspace Preview */}
      <main className="flex-1 w-full px-4 sm:px-6 py-4 sm:py-5">{children}</main>
    </div>
  );
}
