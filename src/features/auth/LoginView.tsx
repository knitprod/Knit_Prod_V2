import { useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  ArrowRight,
  BrainCircuit,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  Clock3,
  Eye,
  EyeOff,
  Layers,
  LayoutGrid,
  Loader2,
  Lock,
  Moon,
  Network,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sun,
  User,
  Workflow,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth.tsx';
import type { ThemeMode } from '../../lib/preferences.ts';

interface PortalMetrics {
  configured: boolean;
  framesSynced: number | null;
  dailyOutputKg: number | null;
  dailyDate: string | null;
  otdPct: number | null;
  yarnAllocationLines: number | null;
  activeOrders: number | null;
  generatedAt: string;
}

interface StreamChannel {
  id: string;
  title: string;
  stat: string;
  subtitle: string;
  icon: typeof Layers;
  iconBgDark: string;
  iconColorDark: string;
  iconBgLight: string;
  iconColorLight: string;
  barColor: string;
}

function formatCompactKg(kg: number | null | undefined): string {
  if (kg === null || kg === undefined || !Number.isFinite(kg)) return '—';
  if (kg >= 1000) {
    const k = kg / 1000;
    return `${k >= 100 ? Math.round(k) : Number(k.toFixed(1))}K Kg`;
  }
  return `${Math.round(kg).toLocaleString('en-US')} Kg`;
}

function formatShortDate(iso: string | null | undefined): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return 'Daily Output';
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return `Output · ${dt.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  })}`;
}

export function LoginView({
  theme,
  onToggleTheme,
}: {
  theme: ThemeMode;
  onToggleTheme: () => void;
}) {
  const { login, health, refreshHealth } = useAuth();

  // Default to signature obsidian portal aesthetic & landing view matching user's design
  const [portalDark, setPortalDark] = useState(true);
  const [view, setView] = useState<'landing' | 'login'>('landing');
  const [activeChannelIdx, setActiveChannelIdx] = useState(0);
  const [hoverPaused, setHoverPaused] = useState(false);
  const [metrics, setMetrics] = useState<PortalMetrics | null>(null);

  // Login form state
  const [uid, setUid] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [showResetHelp, setShowResetHelp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorSeq, setErrorSeq] = useState(0);
  const [logoFailed, setLogoFailed] = useState(false);
  const [poweredFailed, setPoweredFailed] = useState(false);

  // Fetch anonymous live aggregate metrics from server
  useEffect(() => {
    let active = true;
    fetch('/api/public/portal-metrics', { credentials: 'omit' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: PortalMetrics | null) => {
        if (active && json) setMetrics(json);
      })
      .catch(() => {
        // Keep clean dash fallbacks if unreachable
      });
    return () => {
      active = false;
    };
  }, []);

  // Subtle auto-cycling spotlight across the 7 Data Transfer Channels
  useEffect(() => {
    if (view !== 'landing' || hoverPaused) return;
    const timer = window.setInterval(() => {
      setActiveChannelIdx((i) => (i + 1) % 7);
    }, 2800);
    return () => window.clearInterval(timer);
  }, [view, hoverPaused]);

  const dailyCompact = formatCompactKg(metrics?.dailyOutputKg);
  const otdLabel =
    metrics?.otdPct !== null && metrics?.otdPct !== undefined
      ? `${metrics.otdPct.toFixed(1)}%`
      : '—';
  const framesLabel =
    metrics?.framesSynced !== null && metrics?.framesSynced !== undefined
      ? metrics.framesSynced.toLocaleString('en-US')
      : '—';

  const channels: StreamChannel[] = [
    {
      id: 'production',
      title: 'Production',
      stat: dailyCompact === '—' ? 'Live Output' : `${dailyCompact} / Day`,
      subtitle: 'Floor & Frame Output',
      icon: Layers,
      iconBgDark: 'bg-emerald-500/15',
      iconColorDark: 'text-emerald-400',
      iconBgLight: 'bg-emerald-50',
      iconColorLight: 'text-emerald-700',
      barColor: 'bg-emerald-400',
    },
    {
      id: 'planning',
      title: 'Planning',
      stat:
        metrics?.activeOrders !== null && metrics?.activeOrders !== undefined
          ? `${metrics.activeOrders.toLocaleString('en-US')} Orders`
          : 'Synced Live',
      subtitle: 'Shift Schedule & Routing',
      icon: CalendarClock,
      iconBgDark: 'bg-amber-500/15',
      iconColorDark: 'text-amber-400',
      iconBgLight: 'bg-amber-50',
      iconColorLight: 'text-amber-700',
      barColor: 'bg-amber-400',
    },
    {
      id: 'otd',
      title: 'OTD Update',
      stat: otdLabel === '—' ? 'Live Status' : `${otdLabel} On-Time`,
      subtitle: 'Real-time Delivery Milestones',
      icon: Clock3,
      iconBgDark: 'bg-sky-500/15',
      iconColorDark: 'text-sky-400',
      iconBgLight: 'bg-sky-50',
      iconColorLight: 'text-sky-700',
      barColor: 'bg-sky-400',
    },
    {
      id: 'yarn',
      title: 'Yarn Allocations',
      stat:
        metrics?.yarnAllocationLines !== null && metrics?.yarnAllocationLines !== undefined
          ? `${metrics.yarnAllocationLines.toLocaleString('en-US')} Lines`
          : 'Live Lots',
      subtitle: 'Lot Matching & Balances',
      icon: Workflow,
      iconBgDark: 'bg-violet-500/15',
      iconColorDark: 'text-violet-400',
      iconBgLight: 'bg-violet-50',
      iconColorLight: 'text-violet-700',
      barColor: 'bg-violet-400',
    },
    {
      id: 'dashboards',
      title: 'Dashboards',
      stat: 'Live 24/7',
      subtitle: 'Executive Overview',
      icon: LayoutGrid,
      iconBgDark: 'bg-blue-500/15',
      iconColorDark: 'text-blue-400',
      iconBgLight: 'bg-blue-50',
      iconColorLight: 'text-blue-700',
      barColor: 'bg-blue-400',
    },
    {
      id: 'decision',
      title: 'Decision Making',
      stat: 'Smart Assist',
      subtitle: 'Analytics & Bottlenecks',
      icon: BrainCircuit,
      iconBgDark: 'bg-teal-500/15',
      iconColorDark: 'text-teal-400',
      iconBgLight: 'bg-teal-50',
      iconColorLight: 'text-teal-700',
      barColor: 'bg-teal-400',
    },
    {
      id: 'execution',
      title: 'Execution',
      stat: 'Active Shifts',
      subtitle: 'Floor Actions & Handover',
      icon: CheckCircle2,
      iconBgDark: 'bg-rose-500/15',
      iconColorDark: 'text-rose-400',
      iconBgLight: 'bg-rose-50',
      iconColorLight: 'text-rose-700',
      barColor: 'bg-rose-400',
    },
  ];

  const handleTogglePortalTheme = () => {
    setPortalDark((prev) => !prev);
    onToggleTheme();
  };

  const openLogin = () => {
    setError(null);
    setShowResetHelp(false);
    setView('login');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setShowResetHelp(false);
    setSubmitting(true);
    try {
      await login(uid.trim(), password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
      setErrorSeq((n) => n + 1);
    } finally {
      setSubmitting(false);
    }
  };

  const isDark = portalDark;

  return (
    <div
      className={`relative min-h-screen w-full overflow-x-clip flex flex-col transition-colors duration-300 ${
        isDark ? 'bg-[#030812] text-slate-100' : 'bg-[#f1f5f9] text-slate-900'
      }`}
    >
      {/* Ambient Background Matrix & Atmospheric Glows */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div
          className="portal-grid-bg absolute inset-0"
          style={{
            backgroundImage: isDark
              ? 'radial-gradient(rgba(148,163,184,0.16) 1px, transparent 1px)'
              : 'radial-gradient(rgba(15,23,42,0.1) 1px, transparent 1px)',
            backgroundSize: '28px 28px',
            maskImage:
              'radial-gradient(ellipse 85% 80% at 50% 45%, #000 30%, transparent 100%)',
            WebkitMaskImage:
              'radial-gradient(ellipse 85% 80% at 50% 45%, #000 30%, transparent 100%)',
          }}
        />
        <div
          className={`portal-ambient absolute -top-28 left-[18%] h-[420px] w-[420px] rounded-full blur-3xl ${
            isDark ? 'bg-emerald-500/12' : 'bg-emerald-500/10'
          }`}
        />
        <div
          className={`portal-ambient-delayed absolute bottom-[-10%] right-[12%] h-[460px] w-[460px] rounded-full blur-3xl ${
            isDark ? 'bg-cyan-500/12' : 'bg-sky-500/10'
          }`}
        />
      </div>

      {/* Top Portal Header */}
      <header className="relative z-20 mx-auto flex w-full max-w-[1360px] items-center justify-between gap-4 px-5 py-4 sm:px-8">
        {view === 'landing' ? (
          <div
            className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1 text-[11px] font-medium whitespace-nowrap ${
              isDark
                ? 'border-slate-800 bg-[#08111f]/85 text-slate-300'
                : 'border-slate-300/90 bg-white/90 text-slate-700'
            }`}
          >
            <span className="font-semibold tracking-[0.06em] uppercase text-emerald-500">
              System Online
            </span>
            <span aria-hidden="true" className="text-slate-500">
              ·
            </span>
            <span>Plant Data Active</span>
          </div>
        ) : (
          <div className="flex items-center gap-2.5 min-w-0">
            {!logoFailed && (
              <img
                src="/api/assets/brand/logo"
                alt="Epyllion Knitex company logo"
                referrerPolicy="no-referrer"
                onError={() => setLogoFailed(true)}
                className="h-7 w-auto shrink-0 object-contain drop-shadow-[0_2px_10px_rgba(16,185,129,0.2)]"
              />
            )}
            <span className="font-display text-xs sm:text-[13px] font-bold tracking-[0.1em] uppercase whitespace-nowrap truncate">
              Knitting Access Portal
            </span>
          </div>
        )}

        <div className="flex items-center gap-2 shrink-0">
          {view === 'landing' ? (
            <button
              type="button"
              onClick={openLogin}
              className={`inline-flex h-9 items-center gap-2 rounded-lg border px-3.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-all duration-200 active:scale-[0.98] ${
                isDark
                  ? 'border-slate-700/90 bg-[#0a1322]/90 text-slate-100 hover:border-emerald-500/60 hover:bg-[#0e1b30]'
                  : 'border-slate-300 bg-white text-slate-800 hover:border-emerald-600/60 hover:bg-slate-50'
              }`}
            >
              <Lock className="h-3.5 w-3.5 text-emerald-400" />
              <span>Personnel Portal</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setView('landing');
                setShowResetHelp(false);
              }}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3.5 text-xs font-medium whitespace-nowrap shrink-0 transition-all duration-200 active:scale-[0.98] ${
                isDark
                  ? 'border-slate-700/90 bg-[#0a1322]/90 text-slate-200 hover:border-emerald-500/60 hover:text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:border-emerald-600/60 hover:text-slate-950'
              }`}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>View System Flow</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleTogglePortalTheme}
            aria-label={
              isDark
                ? `Switch to light mode (currently ${theme})`
                : `Switch to dark mode (currently ${theme})`
            }
            className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border transition-colors shrink-0 ${
              isDark
                ? 'border-slate-800 bg-[#0a1322]/90 text-slate-300 hover:border-slate-600 hover:text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Main Content Stage */}
      {view === 'landing' ? (
        <main
          key="landing-stage"
          className="relative z-10 mx-auto flex w-full max-w-[1360px] flex-1 items-center px-5 pb-8 pt-2 sm:px-8"
        >
          <div className="grid w-full grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-8">
            {/* LEFT HERO COLUMN */}
            <div className="flex flex-col lg:col-span-5">
              {/* Transparent Company Logo from Database */}
              <div className="portal-enter mb-6">
                {!logoFailed ? (
                  <img
                    src="/api/assets/brand/logo"
                    alt="Epyllion Knitex company logo"
                    referrerPolicy="no-referrer"
                    onError={() => setLogoFailed(true)}
                    className={`h-16 sm:h-20 w-auto object-contain ${
                      isDark ? 'drop-shadow-[0_6px_24px_rgba(16,185,129,0.18)]' : ''
                    }`}
                  />
                ) : (
                  <div className="inline-flex h-14 w-14 items-center justify-center rounded-xl bg-emerald-600 font-display text-xl font-bold text-white">
                    EK
                  </div>
                )}
              </div>

              <div
                className={`portal-enter-1 font-display text-xs font-bold tracking-[0.2em] uppercase ${
                  isDark ? 'text-slate-300' : 'text-slate-600'
                }`}
              >
                Epyllion Knitex Ltd.
              </div>

              <h1 className="portal-enter-1 mt-3 font-display text-[36px] sm:text-[46px] xl:text-[52px] font-extrabold leading-[1.06] tracking-tight">
                <span className={isDark ? 'block text-white' : 'block text-slate-900'}>
                  Where Production
                </span>
                <span
                  className={isDark ? 'block text-[#00d68f]' : 'block text-emerald-700'}
                >
                  Meets Intelligence.
                </span>
              </h1>

              <div
                className={`portal-enter-2 mt-5 space-y-1 text-sm sm:text-base leading-relaxed ${
                  isDark ? 'text-slate-200/95' : 'text-slate-700'
                }`}
              >
                <p>Plan smarter. Monitor faster.</p>
                <p>Make better decisions.</p>
              </div>

              <p
                className={`portal-enter-2 mt-4 text-xs font-medium leading-relaxed ${
                  isDark ? 'text-[#14d990]' : 'text-emerald-700'
                }`}
              >
                <span>Real-time production visibility</span>
                <span aria-hidden="true" className="mx-2 opacity-60">
                  ·
                </span>
                <span>Floor performance</span>
                <span aria-hidden="true" className="mx-2 opacity-60">
                  ·
                </span>
                <span>Smart analytics</span>
              </p>

              {/* Primary CTA */}
              <div className="portal-enter-3 mt-6 flex flex-col items-start gap-2.5">
                <button
                  type="button"
                  onClick={openLogin}
                  className="portal-cta-shimmer group relative inline-flex h-[48px] items-center justify-center gap-2.5 overflow-hidden rounded-xl bg-gradient-to-r from-[#00b876] via-[#05a86e] to-[#009963] px-7 text-sm font-bold text-white shadow-[0_14px_34px_-12px_rgba(0,184,118,0.58)] transition-all duration-200 hover:brightness-110 active:scale-[0.985] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#030812]"
                >
                  <span>Sign In</span>
                  <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
                </button>
                <span
                  className={`text-[11px] italic ${
                    isDark ? 'text-slate-400' : 'text-slate-500'
                  }`}
                >
                  Knitting Performance System
                </span>
              </div>

              {/* Live Database Headline Strip */}
              <div
                className={`portal-enter-4 mt-8 grid grid-cols-3 gap-4 border-t pt-5 ${
                  isDark ? 'border-slate-800/80' : 'border-slate-300/80'
                }`}
              >
                <div>
                  <div
                    className={`font-display text-lg sm:text-2xl font-bold tabular-nums ${
                      isDark ? 'text-white' : 'text-slate-900'
                    }`}
                  >
                    {framesLabel}
                  </div>
                  <div
                    className={`mt-0.5 text-[10px] font-medium tracking-[0.08em] uppercase ${
                      isDark ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    Frames Synced
                  </div>
                </div>

                <div>
                  <div
                    className={`font-display text-lg sm:text-2xl font-bold tabular-nums ${
                      isDark ? 'text-[#00d68f]' : 'text-emerald-700'
                    }`}
                  >
                    {dailyCompact}
                  </div>
                  <div
                    className={`mt-0.5 text-[10px] font-medium tracking-[0.08em] uppercase truncate ${
                      isDark ? 'text-slate-400' : 'text-slate-500'
                    }`}
                    title={metrics?.dailyDate ? `Latest production date: ${metrics.dailyDate}` : undefined}
                  >
                    {formatShortDate(metrics?.dailyDate)}
                  </div>
                </div>

                <div>
                  <div
                    className={`font-display text-lg sm:text-2xl font-bold tabular-nums ${
                      isDark ? 'text-sky-400' : 'text-sky-700'
                    }`}
                  >
                    {otdLabel}
                  </div>
                  <div
                    className={`mt-0.5 text-[10px] font-medium tracking-[0.08em] uppercase ${
                      isDark ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    OTD Actual
                  </div>
                </div>
              </div>
            </div>

            {/* RIGHT PRODUCTION INTELLIGENCE ARCHITECTURE PANEL */}
            <div className="portal-enter-2 lg:col-span-7">
              <div
                className={`relative overflow-hidden rounded-[20px] border p-5 sm:p-6 transition-all duration-300 ${
                  isDark
                    ? 'border-slate-800/90 bg-[#070f1d]/90 shadow-[0_28px_80px_-24px_rgba(0,0,0,0.85)] backdrop-blur-xl'
                    : 'border-slate-200 bg-white/95 shadow-[0_22px_60px_-24px_rgba(15,23,42,0.15)] backdrop-blur-xl'
                }`}
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#00d68f] via-[#22d3ee] to-transparent opacity-90"
                />

                {/* Architecture Header */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                        isDark
                          ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-400'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      <Radio className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <h2
                        className={`font-display text-xs sm:text-sm font-bold tracking-[0.06em] uppercase truncate ${
                          isDark ? 'text-white' : 'text-slate-900'
                        }`}
                      >
                        Production Intelligence Architecture
                      </h2>
                      <p
                        className={`text-[10px] font-medium tracking-[0.08em] uppercase truncate ${
                          isDark ? 'text-emerald-400/90' : 'text-emerald-700'
                        }`}
                      >
                        Knitting engine data dispatch matrix
                      </p>
                    </div>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[10px] font-semibold tracking-[0.08em] uppercase shrink-0 ${
                      isDark
                        ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    <RefreshCw
                      className="h-3 w-3 animate-spin"
                      style={{ animationDuration: '5s' }}
                    />
                    Streaming
                  </span>
                </div>

                {/* Core Hub Card */}
                <div
                  className={`relative mt-5 overflow-hidden rounded-xl border p-4 ${
                    isDark
                      ? 'border-emerald-500/35 bg-gradient-to-r from-[#071e22] via-[#091826] to-[#081322]'
                      : 'border-emerald-200 bg-gradient-to-r from-emerald-50/80 via-white to-sky-50/60'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
                          isDark
                            ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-400 shadow-[0_0_22px_-4px_rgba(16,185,129,0.45)]'
                            : 'border-emerald-300 bg-emerald-100 text-emerald-700'
                        }`}
                      >
                        <Activity className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3
                            className={`font-display text-base font-bold tracking-tight ${
                              isDark ? 'text-white' : 'text-slate-900'
                            }`}
                          >
                            Knitting Engine
                          </h3>
                          <span
                            className={`text-[10px] font-semibold tracking-[0.09em] uppercase ${
                              isDark ? 'text-emerald-300/90' : 'text-emerald-700'
                            }`}
                          >
                            · Core Operational Hub
                          </span>
                        </div>
                        <p
                          className={`mt-0.5 text-xs ${
                            isDark ? 'text-slate-300/90' : 'text-slate-600'
                          }`}
                        >
                          Live cloud dispatch across enterprise factory modules
                        </p>
                      </div>
                    </div>

                    <div className="text-left sm:text-right shrink-0">
                      <div
                        className={`font-mono text-xs font-semibold tabular-nums ${
                          isDark ? 'text-emerald-400' : 'text-emerald-700'
                        }`}
                      >
                        {metrics?.configured ? 'Cloud Connected' : 'Server Proxy'}
                      </div>
                      <div
                        className={`mt-0.5 text-[10px] font-mono ${
                          isDark ? 'text-slate-400' : 'text-slate-500'
                        }`}
                      >
                        {metrics?.activeOrders !== null && metrics?.activeOrders !== undefined
                          ? `${metrics.activeOrders.toLocaleString('en-US')} active orders`
                          : 'Zero browser secrets'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Channels Subheader */}
                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-[10px] font-semibold tracking-[0.08em] uppercase">
                  <span className={isDark ? 'text-slate-300' : 'text-slate-700'}>
                    Data Transfer Channels (7 Active Streams)
                  </span>
                  <span className={isDark ? 'text-emerald-400/90' : 'text-emerald-700'}>
                    Knitting Engine → Live Modules
                  </span>
                </div>

                {/* 7-Module Interactive Stream Grid */}
                <div
                  className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3"
                  onMouseEnter={() => setHoverPaused(true)}
                  onMouseLeave={() => setHoverPaused(false)}
                >
                  {channels.map((ch, idx) => {
                    const Icon = ch.icon;
                    const isActive = idx === activeChannelIdx;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => setActiveChannelIdx(idx)}
                        onMouseEnter={() => setActiveChannelIdx(idx)}
                        className={`group relative flex flex-col justify-between overflow-hidden rounded-xl border p-3 text-left transition-all duration-300 ${
                          isActive
                            ? isDark
                              ? 'border-emerald-400/75 bg-gradient-to-br from-emerald-500/12 via-[#091827] to-[#081322] shadow-[0_0_24px_-10px_rgba(16,185,129,0.6)] -translate-y-0.5'
                              : 'border-emerald-600/70 bg-emerald-50/70 shadow-sm -translate-y-0.5'
                            : isDark
                            ? 'border-slate-800/85 bg-[#0a1322]/75 hover:border-slate-700'
                            : 'border-slate-200 bg-slate-50/70 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <div
                              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-transform duration-200 group-hover:scale-105 ${
                                isDark
                                  ? `${ch.iconBgDark} ${ch.iconColorDark}`
                                  : `${ch.iconBgLight} ${ch.iconColorLight}`
                              }`}
                            >
                              <Icon className="h-3.5 w-3.5" />
                            </div>
                            <span
                              className={`text-xs font-semibold leading-tight ${
                                isDark ? 'text-white' : 'text-slate-900'
                              }`}
                            >
                              {ch.title}
                            </span>
                          </div>

                          <span
                            className={`text-[10px] font-medium leading-tight text-right shrink-0 tabular-nums ${
                              isActive
                                ? isDark
                                  ? 'text-emerald-300'
                                  : 'text-emerald-700'
                                : isDark
                                ? 'text-slate-400'
                                : 'text-slate-500'
                            }`}
                          >
                            {ch.stat}
                          </span>
                        </div>

                        <p
                          className={`mt-2 text-[11px] truncate ${
                            isDark ? 'text-slate-400' : 'text-slate-600'
                          }`}
                        >
                          {ch.subtitle}
                        </p>

                        <div className="mt-2.5 flex items-center gap-2">
                          <div
                            className={`relative h-1 flex-1 overflow-hidden rounded-full ${
                              isDark ? 'bg-slate-800/90' : 'bg-slate-200'
                            }`}
                          >
                            {isActive ? (
                              <div
                                className={`portal-stream-runner absolute inset-y-0 left-0 w-1/2 rounded-full ${ch.barColor}`}
                              />
                            ) : (
                              <div
                                className={`h-full w-1/3 rounded-full opacity-35 ${ch.barColor}`}
                              />
                            )}
                          </div>
                          <span
                            className={`text-[9px] font-semibold tracking-[0.08em] uppercase shrink-0 ${
                              isActive
                                ? isDark
                                  ? 'text-emerald-400'
                                  : 'text-emerald-700'
                                : isDark
                                ? 'text-slate-500'
                                : 'text-slate-400'
                            }`}
                          >
                            {isActive ? 'Transferring' : 'Stream'}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Architecture Card Footer */}
                <div
                  className={`mt-5 flex flex-wrap items-center justify-between gap-3 border-t pt-3.5 text-xs ${
                    isDark ? 'border-slate-800/80' : 'border-slate-200'
                  }`}
                >
                  <div
                    className={`inline-flex items-center gap-2 ${
                      isDark ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    <Network className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Knitting Engine Telemetry Bus</span>
                  </div>

                  <button
                    type="button"
                    onClick={openLogin}
                    className={`group inline-flex items-center gap-1.5 font-semibold transition-colors whitespace-nowrap ${
                      isDark
                        ? 'text-emerald-400 hover:text-emerald-300'
                        : 'text-emerald-700 hover:text-emerald-800'
                    }`}
                  >
                    <span>Access Production System</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-1" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </main>
      ) : (
        /* COMPACT AUTHORIZED PERSONNEL LOGIN VIEW */
        <main
          key="login-stage"
          className="relative z-10 flex flex-1 items-center justify-center px-4 py-4 sm:px-6"
        >
          <div
            className={`portal-enter relative w-full max-w-[540px] overflow-hidden rounded-2xl border transition-all duration-300 ${
              isDark
                ? 'border-slate-800/90 bg-[#070d1b]/92 shadow-[0_28px_80px_-24px_rgba(0,0,0,0.85)] backdrop-blur-xl'
                : 'border-slate-200 bg-white/95 shadow-[0_22px_60px_-24px_rgba(15,23,42,0.16)] backdrop-blur-xl'
            }`}
          >
            <div
              aria-hidden="true"
              className="h-[2px] w-full bg-gradient-to-r from-transparent via-emerald-400/75 to-transparent"
            />

            <div className="p-6 sm:p-7">
              {/* Compact Kicker Row */}
              <div
                className={`portal-enter flex flex-wrap items-center justify-between gap-2 border-b pb-3.5 ${
                  isDark ? 'border-slate-800/80' : 'border-slate-200'
                }`}
              >
                <span
                  className={`font-display text-[11px] font-bold tracking-[0.09em] uppercase ${
                    isDark ? 'text-emerald-400' : 'text-emerald-700'
                  }`}
                >
                  Authorized Personnel Login
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.08em] uppercase ${
                    isDark ? 'text-slate-300' : 'text-slate-600'
                  }`}
                >
                  <Lock className="h-3 w-3 text-emerald-500" />
                  Secure Connection
                </span>
              </div>

              {/* Heading + LARGER Floating Powered By Logo */}
              <div className="portal-enter-1 mt-5 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <h1
                    className={`font-display text-xl sm:text-[25px] font-bold leading-tight tracking-tight ${
                      isDark ? 'text-white' : 'text-slate-900'
                    }`}
                  >
                    Sign In to Your Workspace
                  </h1>
                  <p
                    className={`mt-1.5 text-xs sm:text-[13px] leading-relaxed ${
                      isDark ? 'text-slate-300/90' : 'text-slate-600'
                    }`}
                  >
                    Enter your factory UID and password credentials.
                  </p>
                </div>

                <div className="flex flex-col items-center shrink-0">
                  <span
                    className={`mb-1 text-[9px] font-semibold tracking-[0.16em] uppercase ${
                      isDark ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    Powered by
                  </span>
                  <div className="portal-emblem-float relative flex h-[108px] w-[112px] items-center justify-center">
                    <div
                      aria-hidden="true"
                      className={`absolute inset-1 rounded-full blur-2xl ${
                        isDark ? 'bg-amber-400/22' : 'bg-emerald-500/15'
                      }`}
                    />
                    {!poweredFailed ? (
                      <img
                        src="/api/assets/brand/avatar"
                        alt="Powered by logo"
                        referrerPolicy="no-referrer"
                        onError={() => setPoweredFailed(true)}
                        className="relative z-10 h-[102px] w-[102px] object-contain drop-shadow-[0_8px_22px_rgba(0,0,0,0.5)]"
                      />
                    ) : (
                      <div className="relative z-10 flex h-20 w-20 items-center justify-center rounded-full border border-emerald-500/40 bg-emerald-500/10 text-lg font-bold text-emerald-400">
                        EK
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {health && !health.configured && (
                <div
                  className={`mt-4 rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed ${
                    isDark
                      ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                      : 'border-amber-300 bg-amber-50 text-amber-900'
                  }`}
                >
                  <div className="font-semibold">Server database connection required</div>
                  <p className="mt-0.5">
                    Configure <span className="font-mono">SUPABASE_URL</span> and{' '}
                    <span className="font-mono">SUPABASE_SERVICE_ROLE_KEY</span> in server
                    Secrets. No keys are placed in browser code.
                  </p>
                  <button
                    type="button"
                    onClick={() => void refreshHealth()}
                    className="mt-1.5 font-semibold underline underline-offset-2 hover:opacity-80"
                  >
                    Re-check server connection
                  </button>
                </div>
              )}

              {error && (
                <div
                  key={errorSeq}
                  role="alert"
                  className={`portal-shake mt-4 rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
                    isDark
                      ? 'border-rose-500/40 bg-rose-500/12 text-rose-200'
                      : 'border-rose-200 bg-rose-50 text-rose-800'
                  }`}
                >
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                <div className="portal-enter-2">
                  <label
                    htmlFor="login-uid"
                    className={`mb-1.5 block text-[10px] font-bold tracking-[0.08em] uppercase ${
                      isDark ? 'text-slate-200' : 'text-slate-700'
                    }`}
                  >
                    Login Unique ID (UID) *
                  </label>
                  <div className="group relative">
                    <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 transition-colors group-focus-within:text-emerald-600" />
                    <input
                      id="login-uid"
                      type="text"
                      autoComplete="username"
                      required
                      value={uid}
                      onChange={(e) => setUid(e.target.value)}
                      placeholder="Enter your UID"
                      className={`h-[44px] w-full rounded-xl pl-10 pr-4 text-sm font-medium transition-all duration-200 focus:outline-none focus:ring-2 ${
                        isDark
                          ? 'border border-transparent bg-[#edf2fa] text-slate-900 placeholder:text-slate-400 focus:border-emerald-400 focus:ring-emerald-400/35'
                          : 'border border-slate-300 bg-slate-50/70 text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:ring-emerald-500/25'
                      }`}
                    />
                  </div>
                </div>

                <div className="portal-enter-3">
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label
                      htmlFor="login-password"
                      className={`text-[10px] font-bold tracking-[0.08em] uppercase ${
                        isDark ? 'text-slate-200' : 'text-slate-700'
                      }`}
                    >
                      Password *
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowResetHelp((v) => !v)}
                      className={`text-[10px] font-semibold tracking-[0.06em] uppercase transition-colors ${
                        isDark
                          ? 'text-slate-400 hover:text-emerald-400'
                          : 'text-slate-500 hover:text-emerald-700'
                      }`}
                    >
                      Contact admin for reset
                    </button>
                  </div>

                  <div className="group relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 transition-colors group-focus-within:text-emerald-600" />
                    <input
                      id="login-password"
                      type={showPass ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className={`h-[44px] w-full rounded-xl pl-10 pr-10 text-sm font-medium transition-all duration-200 focus:outline-none focus:ring-2 ${
                        isDark
                          ? 'border border-transparent bg-[#edf2fa] text-slate-900 placeholder:text-slate-400 focus:border-emerald-400 focus:ring-emerald-400/35'
                          : 'border border-slate-300 bg-slate-50/70 text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:ring-emerald-500/25'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      aria-label={showPass ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-500 transition-colors hover:text-slate-800"
                    >
                      {showPass ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>

                  {showResetHelp && (
                    <div
                      className={`portal-enter mt-2 rounded-lg border px-3 py-2 text-[11px] leading-relaxed ${
                        isDark
                          ? 'border-slate-700/80 bg-slate-900/75 text-slate-300'
                          : 'border-slate-200 bg-slate-50 text-slate-600'
                      }`}
                    >
                      Password resets are handled directly by your Epyllion Knitex system
                      administrator. Please share your UID to receive a reset.
                    </div>
                  )}
                </div>

                <div className="portal-enter-4 pt-1">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="portal-cta-shimmer group relative flex h-[46px] w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-gradient-to-r from-[#00b876] via-[#05a86e] to-[#009963] px-5 text-xs sm:text-[13px] font-bold tracking-[0.06em] uppercase text-white shadow-[0_12px_26px_-8px_rgba(0,184,118,0.55)] transition-all duration-200 hover:brightness-110 active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#070d1b]"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Verifying Credentials...</span>
                      </>
                    ) : (
                      <>
                        <span>Authorized Sign In</span>
                        <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
                      </>
                    )}
                  </button>
                </div>
              </form>

              <div
                className={`portal-enter-4 mt-5 flex flex-wrap items-center justify-between gap-2 border-t pt-4 text-[11px] ${
                  isDark
                    ? 'border-slate-800/80 text-slate-400'
                    : 'border-slate-200 text-slate-500'
                }`}
              >
                <div className="inline-flex items-center gap-1.5">
                  <ShieldCheck
                    className={`h-3.5 w-3.5 shrink-0 ${
                      isDark ? 'text-emerald-400' : 'text-emerald-600'
                    }`}
                  />
                  <span>Authorized access only · Activity logging enabled</span>
                </div>
                <span className="font-medium">Epyllion Knitex Ltd.</span>
              </div>
            </div>
          </div>
        </main>
      )}
    </div>
  );
}
