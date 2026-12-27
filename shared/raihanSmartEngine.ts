/**
 * Epyllion Knitex Ltd. — Raihan Deterministic Smart ERP Engine (V2)
 *
 * Pure, browser- and server-safe helpers for:
 * - Canonical factory unit normalization (ESL-EXT-1 -> ESL-EXT-2, EKL=29, Sub-Contact=153)
 * - Longest-match priority unit matching & ESL-EXT-2 pre-launch cutoff (2026-11-01)
 * - Mandatory output sanitization (zero vendor names, URLs, credentials, hashes)
 * - BST (UTC+6) midnight-safe DD-MMM-YYYY date formatting
 * - Deterministic intent routing (Production Ledger, Missing Updates, Monthly Summary,
 *   Daily Floor Report, 7-Day Trend/Momentum Forecast, Quality/Secondary Elements,
 *   8 Order Lookup Cases, Global Summaries)
 * - Exact Markdown table builders & calculation parity helpers
 */

import type { GreyYarnOrderGroup } from './inventoryEngine.ts';
import type { KnittingStatusOrder } from './knittingStatusEngine.ts';

export const RAIHAN_ESL_EXT_2_LAUNCH_DATE = '2026-11-01';
export const RAIHAN_EKL_MACHINE_COUNT = 29;
export const RAIHAN_SUB_CONTACT_FALLBACK_MC = 153;
export const RAIHAN_STANDARD_MC_RATE_KG_DAY = 180;

export interface RaihanCanonicalUnitSpec {
  code: string;
  type: 'In-House' | 'Sub-Contact';
  totalMachines: number;
  targetCapacityKgDay: number;
  avgMcKg: number;
  launchDate: string | null;
  aliases: string[];
}

export const RAIHAN_CANONICAL_UNITS: readonly RaihanCanonicalUnitSpec[] = [
  {
    code: 'EKL',
    type: 'In-House',
    totalMachines: 29,
    targetCapacityKgDay: 6350,
    avgMcKg: 230,
    launchDate: null,
    aliases: ['ekl', 'epyllion knitex'],
  },
  {
    code: 'EFL',
    type: 'In-House',
    totalMachines: 66,
    targetCapacityKgDay: 16140,
    avgMcKg: 230,
    launchDate: null,
    aliases: ['efl', 'efl-1', 'efl 1'],
  },
  {
    code: 'EFL-2',
    type: 'In-House',
    totalMachines: 43,
    targetCapacityKgDay: 12320,
    avgMcKg: 280,
    launchDate: null,
    aliases: ['efl-2', 'efl 2', 'efl2'],
  },
  {
    code: 'Auto Stripe',
    type: 'In-House',
    totalMachines: 10,
    targetCapacityKgDay: 1000,
    avgMcKg: 120,
    launchDate: null,
    aliases: ['auto stripe', 'autostripe', 'auto-stripe', 'auto strip'],
  },
  {
    code: 'EFL-Extension',
    type: 'In-House',
    totalMachines: 38,
    targetCapacityKgDay: 6620,
    avgMcKg: 180,
    launchDate: null,
    aliases: ['efl-extension', 'efl extension', 'efl-ext', 'efl ext', 'eflextension', 'eflext'],
  },
  {
    code: 'ESL-Extension',
    type: 'In-House',
    totalMachines: 36,
    targetCapacityKgDay: 7570,
    avgMcKg: 200,
    launchDate: null,
    aliases: ['esl-extension', 'esl extension', 'esl-ext', 'esl ext', 'eslextension', 'eslext'],
  },
  {
    code: 'ESL-EXT-2',
    type: 'In-House',
    totalMachines: 18,
    targetCapacityKgDay: 4200,
    avgMcKg: 233.33,
    launchDate: RAIHAN_ESL_EXT_2_LAUNCH_DATE,
    aliases: [
      'esl-ext-2',
      'esl ext 2',
      'eslext2',
      'esl-extension-2',
      'eslextension2',
      'esl-ext-1',
      'esl ext 1',
      'eslext1',
      'esl-extension-1',
      'esl extension 1',
      'eslextension1',
    ],
  },
  {
    code: 'Sub-Contact',
    type: 'Sub-Contact',
    totalMachines: RAIHAN_SUB_CONTACT_FALLBACK_MC,
    targetCapacityKgDay: 0,
    avgMcKg: 0,
    launchDate: null,
    aliases: [
      'sub-contact',
      'sub contact',
      'subcontact',
      'sub-contract',
      'sub contract',
      'subcontract',
      'sub-con',
      'subcon',
    ],
  },
];

const UNIT_SPEC_MAP = new Map<string, RaihanCanonicalUnitSpec>(
  RAIHAN_CANONICAL_UNITS.map((u) => [u.code, u])
);

const LONGEST_MATCH_CANDIDATES: Array<{ aliasLower: string; compact: string; canonical: string }> =
  (() => {
    const items: Array<{ aliasLower: string; compact: string; canonical: string }> = [];
    for (const spec of RAIHAN_CANONICAL_UNITS) {
      items.push({
        aliasLower: spec.code.toLowerCase(),
        compact: spec.code.toLowerCase().replace(/[^a-z0-9]/g, ''),
        canonical: spec.code,
      });
      for (const alias of spec.aliases) {
        items.push({
          aliasLower: alias.toLowerCase(),
          compact: alias.toLowerCase().replace(/[^a-z0-9]/g, ''),
          canonical: spec.code,
        });
      }
    }
    const dedup = new Map<string, { aliasLower: string; compact: string; canonical: string }>();
    for (const it of items) {
      if (!dedup.has(it.aliasLower)) dedup.set(it.aliasLower, it);
    }
    return Array.from(dedup.values()).sort((a, b) => b.aliasLower.length - a.aliasLower.length);
  })();

export function getRaihanUnitSpec(canonicalOrRaw: string | null | undefined): RaihanCanonicalUnitSpec | null {
  const canon = normalizeRaihanUnitName(canonicalOrRaw);
  return UNIT_SPEC_MAP.get(canon) ?? null;
}

export function normalizeRaihanUnitName(raw: string | null | undefined): string {
  if (!raw) return 'UNASSIGNED';
  const trimmed = raw.trim();
  if (!trimmed) return 'UNASSIGNED';
  const lower = trimmed.toLowerCase().replace(/\s+/g, ' ');
  const compact = lower.replace(/[^a-z0-9]/g, '');

  // Explicit legacy ESL-EXT-1 / ESL-EXT-2 aliasing first
  if (
    compact === 'eslext1' ||
    compact === 'eslext2' ||
    compact === 'eslextension1' ||
    compact === 'eslextension2' ||
    lower === 'esl-ext-1' ||
    lower === 'esl-ext-2' ||
    lower === 'esl ext 1' ||
    lower === 'esl ext 2'
  ) {
    return 'ESL-EXT-2';
  }

  for (const cand of LONGEST_MATCH_CANDIDATES) {
    if (lower === cand.aliasLower || compact === cand.compact) {
      return cand.canonical;
    }
  }

  if (lower.includes('sub') && (lower.includes('contact') || lower.includes('contract') || lower.includes('con'))) {
    return 'Sub-Contact';
  }

  return trimmed.toUpperCase();
}

/**
 * Longest-match priority unit extraction from natural-language text so
 * ESL-EXT-2 / eslextension1 / ESL-Extension always match before ESL or shorter names.
 */
export function matchCanonicalUnitInText(text: string): string | null {
  if (!text) return null;
  const lower = text.toLowerCase();

  for (const cand of LONGEST_MATCH_CANDIDATES) {
    const escaped = cand.aliasLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i');
    if (regex.test(lower)) {
      return cand.canonical;
    }
  }
  return null;
}

export function isSubContactCanonical(raw: string | null | undefined): boolean {
  return normalizeRaihanUnitName(raw) === 'Sub-Contact';
}

export function getCanonicalMachineCount(
  rawUnit: string | null | undefined,
  recordedMachines?: number | null
): number {
  const canon = normalizeRaihanUnitName(rawUnit);
  if (canon === 'EKL') return RAIHAN_EKL_MACHINE_COUNT;
  if (canon === 'ESL-EXT-2') return 18;
  const spec = UNIT_SPEC_MAP.get(canon);
  if (recordedMachines && Number.isFinite(recordedMachines) && recordedMachines > 0) {
    return Math.round(recordedMachines);
  }
  if (spec) return spec.totalMachines;
  return 0;
}

export function isUnitPreLaunchDate(unitCode: string, isoDate: string): boolean {
  const canon = normalizeRaihanUnitName(unitCode);
  const spec = UNIT_SPEC_MAP.get(canon);
  if (!spec?.launchDate) return false;
  return isoDate.slice(0, 10) < spec.launchDate;
}

// ============================================================================
// MANDATORY OUTPUT SANITIZATION
// ============================================================================

export function sanitizeRaihanOutput(raw: string): string {
  if (!raw) return '';
  let out = raw;

  // Replace vendor / database engine names with neutral internal terminology
  out = out.replace(/\bsupabase\s+database\b/gi, 'Internal ERP Database');
  out = out.replace(/\bsupabase\b/gi, 'Internal ERP Database');
  out = out.replace(/\bpostgresql\b/gi, 'Factory Database');
  out = out.replace(/\bpostgres\b/gi, 'Factory Database');
  out = out.replace(/\bpg_meta\b/gi, 'Factory Database');
  out = out.replace(/\bpostgrest\b/gi, 'Internal ERP Service');

  // Redact JWTs / API keys / password hashes
  out = out.replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, '[redacted]');
  out = out.replace(/\bsb_(?:secret|publishable)_[A-Za-z0-9_-]{6,}\b/gi, '[redacted]');
  out = out.replace(/\bAIza[A-Za-z0-9_-]{16,}\b/g, '[redacted]');
  out = out.replace(/\$scrypt\$[^\s]+/gi, '[redacted]');
  out = out.replace(/\bscrypt:[A-Za-z0-9+/=:$-]{16,}\b/gi, '[redacted]');

  // Redact env var names
  out = out.replace(
    /\b(?:SUPABASE_URL|SUPABASE_SERVICE_ROLE_KEY|SUPABASE_ANON_KEY|SERVICE_ROLE_KEY|DATABASE_URL|GEMINI_API_KEY|SESSION_SECRET|VERCEL_TOKEN)\b/g,
    '[protected configuration]'
  );

  // Strip external URLs (keep safe non-URL paths if any)
  out = out.replace(/https?:\/\/[^\s)>"'`]+/gi, '[internal link removed]');
  out = out.replace(/\b[a-z0-9-]+\.supabase\.co\b/gi, 'Internal ERP Database');

  return out;
}

// ============================================================================
// BST (UTC+6) DATE FORMATTING
// ============================================================================

const MONTHS_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const;

export function toIsoDateBst(raw: unknown): string {
  if (!raw) return '';
  const s = String(raw).trim();
  if (!s) return '';

  // Pure YYYY-MM-DD stays literal
  const pureDate = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (pureDate) return s;

  // ISO timestamp -> convert with UTC+6 (BST) midnight correction
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
    const dt = new Date(s);
    if (!Number.isNaN(dt.getTime())) {
      const bstMs = dt.getTime() + 6 * 3600_000;
      const bst = new Date(bstMs);
      const y = bst.getUTCFullYear();
      const m = String(bst.getUTCMonth() + 1).padStart(2, '0');
      const d = String(bst.getUTCDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
  }

  // DD-MMM-YYYY or DD/MM/YYYY
  const dmyText = s.match(/^(\d{1,2})[-\s/]([A-Za-z]{3,9})[-\s/](\d{2,4})$/);
  if (dmyText) {
    const day = Number(dmyText[1]);
    const monPrefix = dmyText[2].slice(0, 3).toLowerCase();
    const monIdx = MONTHS_SHORT.findIndex((m) => m.toLowerCase() === monPrefix);
    let yr = Number(dmyText[3]);
    if (yr < 100) yr += 2000;
    if (monIdx >= 0 && day >= 1 && day <= 31) {
      return `${yr}-${String(monIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  const fallback = new Date(s);
  if (!Number.isNaN(fallback.getTime())) {
    const bst = new Date(fallback.getTime() + 6 * 3600_000);
    return `${bst.getUTCFullYear()}-${String(bst.getUTCMonth() + 1).padStart(2, '0')}-${String(bst.getUTCDate()).padStart(2, '0')}`;
  }
  return '';
}

export function formatErpDateBst(raw: unknown): string {
  const iso = toIsoDateBst(raw);
  if (!iso) return '—';
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '—';
  const yr = m[1];
  const mo = Number(m[2]) - 1;
  const day = m[3];
  if (mo < 0 || mo > 11) return '—';
  return `${day}-${MONTHS_SHORT[mo]}-${yr}`;
}

export function getBstTodayIso(now: Date = new Date()): string {
  const bst = new Date(now.getTime() + 6 * 3600_000);
  return `${bst.getUTCFullYear()}-${String(bst.getUTCMonth() + 1).padStart(2, '0')}-${String(bst.getUTCDate()).padStart(2, '0')}`;
}

export function shiftIsoDays(isoDate: string, deltaDays: number): string {
  const d = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

export function formatWholeKg(val: unknown): string {
  const n = Number(val ?? 0);
  if (!Number.isFinite(n)) return '0';
  return Math.round(n).toLocaleString('en-US');
}

export function formatNum1(val: unknown): string {
  const n = Number(val ?? 0);
  if (!Number.isFinite(n)) return '0.0';
  return n.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

export function formatNum2(val: unknown): string {
  const n = Number(val ?? 0);
  if (!Number.isFinite(n)) return '0.00';
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// ============================================================================
// CALCULATION PARITY HELPERS
// ============================================================================

export function resolveKnittingCondition(
  greyQty: number,
  knitBalance: number
): 'Complete' | 'Running' | 'Pending' {
  if (knitBalance < 3) return 'Complete';
  if (greyQty > knitBalance) return 'Running';
  return 'Pending';
}

export function resolvePmcOrderStatus(rawStatus: unknown): 'Complete' | 'Cancel' | 'Running' {
  const s = String(rawStatus ?? '').toLowerCase();
  if (s.includes('cancel') || s.includes('drop') || s.includes('stop')) return 'Cancel';
  if (s.includes('complete') || s.includes('close') || s.includes('done') || s.includes('finish')) {
    return 'Complete';
  }
  return 'Running';
}

/** Preserves negative balances exactly per Yarn Allocation specification. */
export function calcYarnAllocationBalance(yarnRqQty: number, allocatedQty: number): number {
  const req = Number.isFinite(yarnRqQty) ? yarnRqQty : 0;
  const alloc = Number.isFinite(allocatedQty) ? allocatedQty : 0;
  return req - alloc;
}

export function calcGreyFabricStockFallback(
  netReceivedQty: number,
  netIssuedQty: number,
  rawStockQty?: number | null
): number {
  if (rawStockQty !== null && rawStockQty !== undefined && Number.isFinite(Number(rawStockQty))) {
    return Math.round(Number(rawStockQty));
  }
  return Math.round(Math.max(0, netReceivedQty - netIssuedQty));
}

export function calcGreyYarnRowFallbacks(input: {
  bookingQty?: number | null;
  yarnRequired?: number | null;
  netReceived?: number | null;
  netIssued?: number | null;
  excessIssued?: number | null;
  stockQty?: number | null;
  issuedBalance?: number | null;
}): {
  bookingQty: number;
  yarnRequired: number;
  netReceived: number;
  netIssued: number;
  excessIssued: number;
  stockQty: number;
  issuedBalance: number;
} {
  const bookingQty = Math.round(Number(input.bookingQty ?? 0) || 0);
  const yarnRequired = Math.round(Number(input.yarnRequired ?? input.bookingQty ?? 0) || 0);
  const netReceived = Math.round(Number(input.netReceived ?? 0) || 0);
  const netIssued = Math.round(Number(input.netIssued ?? 0) || 0);

  const excessIssued =
    yarnRequired > 0
      ? netIssued > yarnRequired
        ? Math.round(netIssued - yarnRequired)
        : 0
      : 0;

  const stockQty =
    input.stockQty !== null && input.stockQty !== undefined && Number.isFinite(Number(input.stockQty))
      ? Math.round(Number(input.stockQty))
      : Math.round(Math.max(0, netReceived - netIssued));

  const issuedBalance =
    yarnRequired > 0
      ? Math.round(Math.max(0, yarnRequired - netIssued))
      : 0;

  return {
    bookingQty,
    yarnRequired,
    netReceived,
    netIssued,
    excessIssued,
    stockQty,
    issuedBalance,
  };
}

// ============================================================================
// ORDER NUMBER EXTRACTION & MULTI-TURN CONTEXT
// ============================================================================

const ORDER_STOPWORDS = new Set([
  'esl-ext-2', 'esl-ext-1', 'efl-2', 'efl-1', 'ekl', 'efl', 'esl',
  '2024', '2025', '2026', '2027', '2028', '30', '60', '90', '180', '80',
]);

export function extractOrderNo(
  message: string,
  history?: Array<{ role: 'user' | 'assistant'; text: string }>,
  activeOrderNo?: string | null
): string | null {
  const clean = message.trim();

  // Explicit patterns: EWO-12345, KP-2026-101, 26-001234, WO12345, or "order 123456"
  const explicitMatch = clean.match(
    /\b(?:order|ewo|wo|wa|job|po)\s*(?:no\.?|number|#|:)?\s*([A-Za-z0-9][A-Za-z0-9\-/]{3,28})\b/i
  );
  if (explicitMatch) {
    const candidate = explicitMatch[1].replace(/[.,;:!?)]+$/, '');
    if (/\d/.test(candidate) && !ORDER_STOPWORDS.has(candidate.toLowerCase())) {
      return candidate.toUpperCase();
    }
  }

  // Stand-alone order codes containing hyphen/slash + digits or prefix like EWO/KP/WA/EKL + digits
  const tokenMatches = clean.match(/\b[A-Za-z0-9]{2,12}[-/][A-Za-z0-9\-/]*\d[A-Za-z0-9\-/]*\b/g) ?? [];
  for (const rawTok of tokenMatches) {
    const tok = rawTok.replace(/[.,;:!?)]+$/, '');
    const lower = tok.toLowerCase();
    if (ORDER_STOPWORDS.has(lower)) continue;
    // Skip ISO dates (YYYY-MM-DD) and DD-MMM-YYYY
    if (/^\d{4}-\d{2}-\d{2}$/.test(tok)) continue;
    if (/^\d{1,2}-[a-z]{3}-\d{4}$/i.test(tok)) continue;
    if (/^\d{4}-\d{2}$/.test(tok)) continue;
    if (tok.length >= 5) return tok.toUpperCase();
  }

  // Long pure numeric order numbers (5+ digits)
  const numMatch = clean.match(/\b(\d{5,14})\b/);
  if (numMatch) {
    return numMatch[1];
  }

  // Context inheritance: follow-up messages referencing the active order
  if (activeOrderNo && activeOrderNo.trim()) {
    return activeOrderNo.trim().toUpperCase();
  }

  // Recover from recent history if present
  if (history && history.length > 0) {
    for (let i = history.length - 1; i >= Math.max(0, history.length - 4); i--) {
      const h = history[i];
      if (!h.text) continue;
      const m = h.text.match(/\*\*Order\s+([A-Z0-9][A-Z0-9\-/]{3,28})\*\*/i)
        ?? h.text.match(/\b(EWO[-/]?[A-Z0-9\-/]{3,20})\b/i);
      if (m && /\d/.test(m[1]) && !ORDER_STOPWORDS.has(m[1].toLowerCase())) {
        return m[1].toUpperCase();
      }
    }
  }

  return null;
}

export function extractColorFilter(message: string, availableColors: string[]): string | null {
  const lower = message.toLowerCase();
  if (availableColors.length === 0) return null;

  // Sort longest color names first so "Grey Mix" matches before "Grey"
  const sorted = [...availableColors]
    .map((c) => c.trim())
    .filter((c) => c.length >= 2 && c !== '—')
    .sort((a, b) => b.length - a.length);

  for (const color of sorted) {
    const escaped = color.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(lower)) {
      return color;
    }
  }
  return null;
}

// ============================================================================
// INTENT CLASSIFICATION (DETERMINISTIC-FIRST)
// ============================================================================

export type RaihanViewMode =
  | 'all'
  | 'production'
  | 'allocation'
  | 'grey_stock'
  | 'grey_yarn_stock';

export type RaihanIntentKind =
  | 'missing_updates'
  | 'monthly_summary'
  | 'daily_report'
  | 'trend_forecast'
  | 'quality_elements'
  | 'allocation_only'
  | 'grey_stock_only'
  | 'grey_yarn_stock_only'
  | 'production_only'
  | 'completion_forecast'
  | 'color_filter'
  | 'order_full'
  | 'global_summary'
  | 'open_ended';

export interface ClassifiedRaihanIntent {
  kind: RaihanIntentKind;
  orderNo: string | null;
  hasExplicitOrderInMessage: boolean;
  unit: string | null;
  specificDateIso: string | null;
  monthKey: string | null; // YYYY-MM
  daysBack: number;
  buyerHint: string | null;
  globalTarget?: 'grey_yarn_stock' | 'grey_stock' | 'yarn_allocation' | 'orders' | 'production';
}

const MONTH_NAME_MAP: Record<string, string> = {
  january: '01', jan: '01',
  february: '02', feb: '02',
  march: '03', mar: '03',
  april: '04', apr: '04',
  may: '05',
  june: '06', jun: '06',
  july: '07', jul: '07',
  august: '08', aug: '08',
  september: '09', sep: '09', sept: '09',
  october: '10', oct: '10',
  november: '11', nov: '11',
  december: '12', dec: '12',
};

function parseMonthHint(lower: string): string | null {
  const isoYm = lower.match(/\b(20\d{2})-(0[1-9]|1[0-2])\b/);
  if (isoYm) return `${isoYm[1]}-${isoYm[2]}`;

  for (const [name, num] of Object.entries(MONTH_NAME_MAP)) {
    const m = lower.match(new RegExp(`\\b${name}(?:\\s+(20\\d{2}))?\\b`, 'i'));
    if (m) {
      const year = m[1] || getBstTodayIso().slice(0, 4);
      return `${year}-${num}`;
    }
  }
  return null;
}

function parseDateHint(lower: string): string | null {
  const todayIso = getBstTodayIso();
  if (/\btoday\b|\btoday's\b/.test(lower)) return todayIso;
  if (/\byesterday\b/.test(lower)) return shiftIsoDays(todayIso, -1);

  const iso = lower.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (iso) return iso[1];

  const dmy = lower.match(/\b(\d{1,2})[-\s/]([a-z]{3,9})[-\s/](20\d{2})\b/i);
  if (dmy) {
    const parsed = toIsoDateBst(`${dmy[1]}-${dmy[2]}-${dmy[3]}`);
    if (parsed) return parsed;
  }
  return null;
}

export function classifyRaihanIntent(
  message: string,
  history?: Array<{ role: 'user' | 'assistant'; text: string }>,
  activeOrderNo?: string | null
): ClassifiedRaihanIntent {
  const lower = message.toLowerCase().trim();
  const unit = matchCanonicalUnitInText(message);
  const directOrder = extractOrderNo(message);
  const resolvedOrder = directOrder ?? extractOrderNo(message, history, activeOrderNo);
  const hasExplicitOrderInMessage = Boolean(directOrder);
  const monthKey = parseMonthHint(lower);
  const specificDateIso = parseDateHint(lower);
  const daysMatch = lower.match(/(?:last|past)\s+(\d{1,3})\s+days?/);
  const daysBack = daysMatch ? Math.min(120, Math.max(1, Number(daysMatch[1]))) : 30;

  // Buyer extraction hint ("for buyer X" / "buyer X")
  const buyerMatch = message.match(/\bbuyer\s+(?:is\s+|:\s*)?([A-Za-z0-9&.\- ]{2,30}?)(?:\s+(?:summary|stock|orders?|total|status|report)|\?|$)/i);
  const buyerHint = buyerMatch ? buyerMatch[1].trim() : null;

  // 1. Missing production updates
  if (/\bmissing\b|\bnot updated\b|\bpending update|\bmissed\s+date|\bmissing\s+date|\bgap\b/.test(lower)) {
    return {
      kind: 'missing_updates',
      orderNo: null,
      hasExplicitOrderInMessage: false,
      unit,
      specificDateIso,
      monthKey,
      daysBack,
      buyerHint,
    };
  }

  // 2. Quality & Secondary Elements
  if (
    /\breject\b|\bhold\b|\bjhute\b|\bcut\s*pcs\b|\bneedle\b|\bsinker\b|\boil\b|\bbelt\b|\bspare\s*part|\bconsumable|\bsecondary\s+element/.test(
      lower
    ) &&
    !hasExplicitOrderInMessage
  ) {
    return {
      kind: 'quality_elements',
      orderNo: null,
      hasExplicitOrderInMessage: false,
      unit,
      specificDateIso,
      monthKey,
      daysBack,
      buyerHint,
    };
  }

  // 3. Order-level Forecast (when an order is explicit or active)
  const asksForecast = /\bforecast\b|\beta\b|\bcompletion\b|\bwhen will\b|\bfinish\b|\bdays left\b|\bmachines? needed\b|\bpace\b/.test(lower);
  if (asksForecast && resolvedOrder && !/\b7[\s-]?day|\bweek|\bmomentum|\bproduction\s+trend/.test(lower)) {
    return {
      kind: 'completion_forecast',
      orderNo: resolvedOrder,
      hasExplicitOrderInMessage,
      unit,
      specificDateIso,
      monthKey,
      daysBack,
      buyerHint,
    };
  }

  // 4. 7-Day Trend & Weighted Momentum Forecast
  if (/\b7[\s-]?day\b|\btrend\b|\bmomentum\b|\bweighted\b|\bweekly\s+forecast\b|\bproduction\s+forecast\b/.test(lower)) {
    return {
      kind: 'trend_forecast',
      orderNo: null,
      hasExplicitOrderInMessage: false,
      unit,
      specificDateIso,
      monthKey,
      daysBack: 7,
      buyerHint,
    };
  }

  // 5. Explicit Order Follow-up / Section Views
  const asksGreyYarn = /\bgrey\s*yarn\b|\byarn\s*stock\b/.test(lower);
  const asksGreyFabric = /\bgrey\s*(?:fabric\s*)?stock\b|\bfabric\s*stock\b/.test(lower);
  const asksAllocation = /\ballocation\b|\ballocated\b|\byarn\s+alloc/.test(lower);
  const asksProductionOnly = /^\s*production\s*$|^\s*production\s+(?:data|only|details?)\s*$|\bonly\s+production\b/.test(lower);
  const asksColorOnly = /\bonly\b/.test(lower) && !asksAllocation && !asksGreyFabric && !asksGreyYarn && !asksProductionOnly;

  // Global summary detection (no explicit order in message, and either asks summary/total or not short follow-up)
  const isGlobalWord = /\bsummary\b|\btotal\b|\ball\b|\bglobal\b|\boverall\b|\btop\b|\blist\b/.test(lower);
  const isShortFollowUp =
    !hasExplicitOrderInMessage &&
    Boolean(resolvedOrder) &&
    lower.length <= 40 &&
    (asksGreyYarn || asksGreyFabric || asksAllocation || asksProductionOnly || asksColorOnly || asksForecast);

  if (hasExplicitOrderInMessage || isShortFollowUp) {
    if (asksGreyYarn) {
      return {
        kind: 'grey_yarn_stock_only',
        orderNo: resolvedOrder,
        hasExplicitOrderInMessage,
        unit,
        specificDateIso,
        monthKey,
        daysBack,
        buyerHint,
      };
    }
    if (asksGreyFabric) {
      return {
        kind: 'grey_stock_only',
        orderNo: resolvedOrder,
        hasExplicitOrderInMessage,
        unit,
        specificDateIso,
        monthKey,
        daysBack,
        buyerHint,
      };
    }
    if (asksAllocation) {
      return {
        kind: 'allocation_only',
        orderNo: resolvedOrder,
        hasExplicitOrderInMessage,
        unit,
        specificDateIso,
        monthKey,
        daysBack,
        buyerHint,
      };
    }
    if (asksProductionOnly) {
      return {
        kind: 'production_only',
        orderNo: resolvedOrder,
        hasExplicitOrderInMessage,
        unit,
        specificDateIso,
        monthKey,
        daysBack,
        buyerHint,
      };
    }
    if (asksColorOnly) {
      return {
        kind: 'color_filter',
        orderNo: resolvedOrder,
        hasExplicitOrderInMessage,
        unit,
        specificDateIso,
        monthKey,
        daysBack,
        buyerHint,
      };
    }
    return {
      kind: 'order_full',
      orderNo: resolvedOrder,
      hasExplicitOrderInMessage,
      unit,
      specificDateIso,
      monthKey,
      daysBack,
      buyerHint,
    };
  }

  // 6. Global Inventory / Allocation / Order Summaries
  if (asksGreyYarn && (isGlobalWord || !resolvedOrder)) {
    return {
      kind: 'global_summary',
      orderNo: null,
      hasExplicitOrderInMessage: false,
      unit,
      specificDateIso,
      monthKey,
      daysBack,
      buyerHint,
      globalTarget: 'grey_yarn_stock',
    };
  }
  if (asksGreyFabric && (isGlobalWord || !resolvedOrder)) {
    return {
      kind: 'global_summary',
      orderNo: null,
      hasExplicitOrderInMessage: false,
      unit,
      specificDateIso,
      monthKey,
      daysBack,
      buyerHint,
      globalTarget: 'grey_stock',
    };
  }
  if (asksAllocation && (isGlobalWord || !resolvedOrder)) {
    return {
      kind: 'global_summary',
      orderNo: null,
      hasExplicitOrderInMessage: false,
      unit,
      specificDateIso,
      monthKey,
      daysBack,
      buyerHint,
      globalTarget: 'yarn_allocation',
    };
  }

  // 7. Daily / Today / Yesterday / Date-Specific Floor Report
  if (
    specificDateIso ||
    /\btoday\b|\byesterday\b|\bdaily\s+report\b|\bfloor\s+report\b|\blatest\s+production\b/.test(lower)
  ) {
    return {
      kind: 'daily_report',
      orderNo: null,
      hasExplicitOrderInMessage: false,
      unit,
      specificDateIso,
      monthKey,
      daysBack: 1,
      buyerHint,
    };
  }

  // 8. Monthly Unit-by-Unit Summary
  if (
    monthKey ||
    /\bmonthly\b|\bunit[\s-]by[\s-]unit\b|\bunit\s+summary\b|\bproduction\s+summary\b|\bcompare\b.*capacity/.test(
      lower
    )
  ) {
    return {
      kind: 'monthly_summary',
      orderNo: null,
      hasExplicitOrderInMessage: false,
      unit,
      specificDateIso,
      monthKey,
      daysBack,
      buyerHint,
    };
  }

  // 9. Unit-specific status
  if (unit) {
    return {
      kind: 'monthly_summary',
      orderNo: null,
      hasExplicitOrderInMessage: false,
      unit,
      specificDateIso,
      monthKey,
      daysBack,
      buyerHint,
    };
  }

  // 10. Open-ended fallback to Gemini (if user greets, asks "how", "why", etc.)
  if (/\border\s+summary\b|\boverall\s+summary\b|\berp\s+summary\b/.test(lower)) {
    return {
      kind: 'global_summary',
      orderNo: null,
      hasExplicitOrderInMessage: false,
      unit,
      specificDateIso,
      monthKey,
      daysBack,
      buyerHint,
      globalTarget: 'orders',
    };
  }

  return {
    kind: 'open_ended',
    orderNo: resolvedOrder,
    hasExplicitOrderInMessage: false,
    unit,
    specificDateIso,
    monthKey,
    daysBack,
    buyerHint,
  };
}

// ============================================================================
// COMPLETION FORECAST ENGINE
// ============================================================================

export interface ForecastOrderLineInput {
  color: string;
  fabType: string;
  reqQty: number;
  greyQty: number;
  production: number;
  hold: number;
  knitBalance: number;
  avgProdPerDay: number;
  pmcStartIso?: string;
  actualStartIso?: string;
  pmcEndIso?: string;
  status?: string;
}

export interface OrderCompletionForecastResult {
  totalBalanceKg: number;
  totalGreyKg: number;
  totalProductionKg: number;
  totalHoldKg: number;
  activeDailyRateKg: number;
  fullCapacityRateKg: number;
  estDaysActivePace: number | null;
  estDaysFullCapacity: number | null;
  projectedEtaActive: string;
  projectedEtaFullCap: string;
  targetEndDate: string;
  targetRunRateKgDay: number | null;
  estimatedMachinesNeeded: number | null;
  flags: string[];
  markdown: string;
}

export function buildCompletionForecast(
  orderNo: string,
  items: ForecastOrderLineInput[],
  referenceIso: string = getBstTodayIso()
): OrderCompletionForecastResult {
  const totalBalanceKg = items.reduce((s, i) => s + Math.max(0, i.knitBalance), 0);
  const totalGreyKg = items.reduce((s, i) => s + Math.max(0, i.greyQty), 0);
  const totalProductionKg = items.reduce((s, i) => s + Math.max(0, i.production), 0);
  const totalHoldKg = items.reduce((s, i) => s + Math.max(0, i.hold), 0);
  const itemCount = Math.max(1, items.length);

  // Derive active daily run-rate from recorded avg_prod_day or elapsed days since actual start
  let activeDailyRateKg = items.reduce((s, i) => s + (i.avgProdPerDay > 0 ? i.avgProdPerDay : 0), 0);
  if (activeDailyRateKg <= 0 && totalProductionKg > 0) {
    const startDates = items
      .map((i) => i.actualStartIso || i.pmcStartIso || '')
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort();
    if (startDates.length > 0) {
      const startMs = new Date(`${startDates[0]}T00:00:00Z`).getTime();
      const refMs = new Date(`${referenceIso}T00:00:00Z`).getTime();
      const elapsedDays = Math.max(1, Math.round((refMs - startMs) / 86_400_000));
      activeDailyRateKg = totalProductionKg / Math.min(elapsedDays, 90);
    }
  }

  const fullCapacityRateKg = Math.max(
    itemCount * RAIHAN_STANDARD_MC_RATE_KG_DAY,
    activeDailyRateKg
  );

  const estDaysActivePace =
    totalBalanceKg <= 3
      ? 0
      : activeDailyRateKg > 0
      ? Math.ceil(totalBalanceKg / activeDailyRateKg)
      : null;

  const estDaysFullCapacity =
    totalBalanceKg <= 3
      ? 0
      : fullCapacityRateKg > 0
      ? Math.ceil(totalBalanceKg / fullCapacityRateKg)
      : null;

  const projectedEtaActive =
    totalBalanceKg <= 3
      ? 'Completed'
      : estDaysActivePace !== null
      ? formatErpDateBst(shiftIsoDays(referenceIso, estDaysActivePace))
      : 'Insufficient pace data';

  const projectedEtaFullCap =
    totalBalanceKg <= 3
      ? 'Completed'
      : estDaysFullCapacity !== null
      ? formatErpDateBst(shiftIsoDays(referenceIso, estDaysFullCapacity))
      : '—';

  const endDates = items
    .map((i) => i.pmcEndIso || '')
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort();
  const latestEndIso = endDates[endDates.length - 1] ?? '';
  const targetEndDate = latestEndIso ? formatErpDateBst(latestEndIso) : '—';

  let targetRunRateKgDay: number | null = null;
  let estimatedMachinesNeeded: number | null = null;
  const flags: string[] = [];

  if (latestEndIso && totalBalanceKg > 3) {
    const endMs = new Date(`${latestEndIso}T00:00:00Z`).getTime();
    const refMs = new Date(`${referenceIso}T00:00:00Z`).getTime();
    const daysToEnd = Math.round((endMs - refMs) / 86_400_000);
    if (daysToEnd > 0) {
      targetRunRateKgDay = totalBalanceKg / daysToEnd;
      estimatedMachinesNeeded = Math.max(
        1,
        Math.ceil(targetRunRateKgDay / RAIHAN_STANDARD_MC_RATE_KG_DAY)
      );
    } else {
      flags.push(`Overdue by ${Math.abs(daysToEnd)} day(s) past PMC Knit End (${targetEndDate}).`);
      targetRunRateKgDay = totalBalanceKg;
      estimatedMachinesNeeded = Math.max(
        1,
        Math.ceil(totalBalanceKg / RAIHAN_STANDARD_MC_RATE_KG_DAY)
      );
    }
  }

  const idleLines = items.filter((i) => i.production <= 0 && i.knitBalance >= 3);
  if (idleLines.length > 0) {
    flags.push(`${idleLines.length} line(s) are currently idle (**0 kg** produced with remaining balance).`);
  }
  const stoppedLines = items.filter((i) =>
    /stop|cancel|pause|hold/i.test(i.status ?? '')
  );
  if (stoppedLines.length > 0) {
    flags.push(`${stoppedLines.length} line(s) flagged as stopped/held in ERP records.`);
  }
  if (totalHoldKg > 0) {
    flags.push(`Hold quantity detected: **${formatWholeKg(totalHoldKg)} kg**.`);
  }

  const lines: string[] = [
    `Hey there! Raihan here! Here is the **Completion Forecast** for **Order ${orderNo}**:`,
    '',
    `| Metric | Value |`,
    `|---|---|`,
    `| Remaining Balance | ${formatWholeKg(totalBalanceKg)} kg |`,
    `| Current Active Run-Rate | ${activeDailyRateKg > 0 ? `${formatWholeKg(activeDailyRateKg)} kg/day` : '0 kg/day (idle)'} |`,
    `| Est. Days (Current Pace) | ${estDaysActivePace !== null ? `${estDaysActivePace} day(s)` : '—'} |`,
    `| Projected ETA (Current Pace) | ${projectedEtaActive} |`,
    `| Full-Capacity Rate (180 kg/MC/d) | ${formatWholeKg(fullCapacityRateKg)} kg/day (${itemCount} line(s)) |`,
    `| Est. Days (Full Capacity) | ${estDaysFullCapacity !== null ? `${estDaysFullCapacity} day(s)` : '—'} |`,
    `| Projected ETA (Full Capacity) | ${projectedEtaFullCap} |`,
    `| PMC Knit End Target | ${targetEndDate} |`,
    `| Target Run-Rate to Hit End | ${targetRunRateKgDay !== null ? `${formatWholeKg(targetRunRateKgDay)} kg/day (~${estimatedMachinesNeeded} machine(s) needed)` : '—'} |`,
  ];

  if (flags.length > 0) {
    lines.push('', '**Operational Flags:**');
    for (const f of flags) {
      lines.push(`- ${f}`);
    }
  }

  return {
    totalBalanceKg,
    totalGreyKg,
    totalProductionKg,
    totalHoldKg,
    activeDailyRateKg,
    fullCapacityRateKg,
    estDaysActivePace,
    estDaysFullCapacity,
    projectedEtaActive,
    projectedEtaFullCap,
    targetEndDate,
    targetRunRateKgDay,
    estimatedMachinesNeeded,
    flags,
    markdown: lines.join('\n'),
  };
}

// ============================================================================
// EXACT MARKDOWN TABLE BUILDERS
// ============================================================================

export interface RaihanProductionLineRow {
  color: string;
  fabType: string;
  gsm: string;
  width: string;
  pmcStart: string;
  pmcEnd: string;
  actualStart: string;
  actualEnd: string;
  reqQty: number;
  greyQty: number;
  production: number;
  hold: number;
  reject: number;
  balance: number;
}

export function buildProductionDataTableMarkdown(rows: RaihanProductionLineRow[]): string {
  if (rows.length === 0) return 'Looks like there isn\'t any production data for that.';

  const sorted = [...rows].sort((a, b) => {
    const cCmp = a.color.localeCompare(b.color);
    if (cCmp !== 0) return cCmp;
    return a.fabType.localeCompare(b.fabType);
  });

  const totals = sorted.reduce(
    (acc, r) => ({
      reqQty: acc.reqQty + r.reqQty,
      greyQty: acc.greyQty + r.greyQty,
      production: acc.production + r.production,
      hold: acc.hold + r.hold,
      reject: acc.reject + r.reject,
      balance: acc.balance + r.balance,
    }),
    { reqQty: 0, greyQty: 0, production: 0, hold: 0, reject: 0, balance: 0 }
  );

  const lines: string[] = [
    '| Color | Fabric Type | GSM | Width | PMC Start | PMC End | Actual Start | Actual End | Req. QTY | Grey QTY | Production | Hold | Reject | Balance |',
    '|---|---|---|---|---|---|---|---|---:|---:|---:|---:|---:|---:|',
  ];

  for (const r of sorted) {
    lines.push(
      `| ${r.color || '—'} | ${r.fabType || '—'} | ${r.gsm || '—'} | ${r.width || '—'} | ${r.pmcStart || '—'} | ${r.pmcEnd || '—'} | ${r.actualStart || '—'} | ${r.actualEnd || '—'} | ${formatWholeKg(r.reqQty)} | ${formatWholeKg(r.greyQty)} | ${formatWholeKg(r.production)} | ${formatWholeKg(r.hold)} | ${formatWholeKg(r.reject)} | ${formatWholeKg(r.balance)} |`
    );
  }

  lines.push(
    `| **Total** | **${sorted.length} line(s)** | — | — | — | — | — | — | **${formatWholeKg(totals.reqQty)}** | **${formatWholeKg(totals.greyQty)}** | **${formatWholeKg(totals.production)}** | **${formatWholeKg(totals.hold)}** | **${formatWholeKg(totals.reject)}** | **${formatWholeKg(totals.balance)}** |`
  );

  return lines.join('\n');
}

export interface RaihanAllocatedYarnRow {
  color: string;
  fabType: string;
  allocatedYarn: string;
  lot: string;
  spinner: string;
  allocatedQty: number;
}

/**
 * Strictly includes ONLY rows where allocatedQty > 0 AND allocatedYarn is non-empty,
 * grouped by Color + Fabric Type + Allocated Yarn + Lot + Spinner,
 * sorted Color -> Fabric Type -> Allocated Yarn.
 */
export function buildAllocatedYarnTableMarkdown(rows: RaihanAllocatedYarnRow[]): {
  markdown: string;
  grouped: RaihanAllocatedYarnRow[];
  totalAllocated: number;
} {
  const valid = rows.filter(
    (r) => Number(r.allocatedQty) > 0 && String(r.allocatedYarn ?? '').trim() !== '' && String(r.allocatedYarn ?? '').trim() !== '—'
  );

  if (valid.length === 0) {
    return {
      markdown: "Looks like there isn't any allocated yarn data (with positive qty and yarn count) for that.",
      grouped: [],
      totalAllocated: 0,
    };
  }

  const groupMap = new Map<string, RaihanAllocatedYarnRow>();
  for (const r of valid) {
    const key = [
      (r.color || '—').trim().toLowerCase(),
      (r.fabType || '—').trim().toLowerCase(),
      r.allocatedYarn.trim().toLowerCase(),
      (r.lot || '—').trim().toLowerCase(),
      (r.spinner || '—').trim().toLowerCase(),
    ].join('||');
    const existing = groupMap.get(key);
    if (existing) {
      existing.allocatedQty += Number(r.allocatedQty);
    } else {
      groupMap.set(key, {
        color: (r.color || '—').trim(),
        fabType: (r.fabType || '—').trim(),
        allocatedYarn: r.allocatedYarn.trim(),
        lot: (r.lot || '—').trim(),
        spinner: (r.spinner || '—').trim(),
        allocatedQty: Number(r.allocatedQty),
      });
    }
  }

  const grouped = Array.from(groupMap.values()).sort((a, b) => {
    const cCmp = a.color.localeCompare(b.color);
    if (cCmp !== 0) return cCmp;
    const fCmp = a.fabType.localeCompare(b.fabType);
    if (fCmp !== 0) return fCmp;
    return a.allocatedYarn.localeCompare(b.allocatedYarn);
  });

  const totalAllocated = grouped.reduce((s, r) => s + r.allocatedQty, 0);

  const lines: string[] = [
    '| Color | Fabric Type | Allocated Yarn | Lot | Spinner | Sum of Allocated QTY |',
    '|---|---|---|---|---|---:|',
  ];
  for (const r of grouped) {
    lines.push(
      `| ${r.color} | ${r.fabType} | ${r.allocatedYarn} | ${r.lot} | ${r.spinner} | ${formatWholeKg(r.allocatedQty)} |`
    );
  }
  lines.push(
    `| **Total** | **${grouped.length} group(s)** | — | — | — | **${formatWholeKg(totalAllocated)}** |`
  );

  return { markdown: lines.join('\n'), grouped, totalAllocated };
}

export interface RaihanGreyFabricStockRow {
  orderNo: string;
  colour: string;
  fabStyle: string;
  fabType: string;
  buyer: string;
  ownerUnit: string;
  totalGreyQty: number;
  netReceivedQty: number;
  netIssuedQty: number;
  stockQty: number;
}

export function buildGreyFabricStockTableMarkdown(rows: RaihanGreyFabricStockRow[]): string {
  if (rows.length === 0) return "Looks like there isn't any Grey Fabric Stock data for that.";

  const totals = rows.reduce(
    (acc, r) => ({
      grey: acc.grey + Math.round(r.totalGreyQty),
      recv: acc.recv + Math.round(r.netReceivedQty),
      issued: acc.issued + Math.round(r.netIssuedQty),
      stock: acc.stock + Math.round(r.stockQty),
    }),
    { grey: 0, recv: 0, issued: 0, stock: 0 }
  );

  const lines: string[] = [
    '| Order No. | Colour | Fabric Style | Fabrics Type | Buyer | Owner Unit | Total Grey QTY | Net Received Qty.-Kg | Net Issued Qty.-Kg | Stock Qty. Kg |',
    '|---|---|---|---|---|---|---:|---:|---:|---:|',
  ];
  for (const r of rows) {
    lines.push(
      `| ${r.orderNo || '—'} | ${r.colour || '—'} | ${r.fabStyle || '—'} | ${r.fabType || '—'} | ${r.buyer || '—'} | ${r.ownerUnit || '—'} | ${formatWholeKg(r.totalGreyQty)} | ${formatWholeKg(r.netReceivedQty)} | ${formatWholeKg(r.netIssuedQty)} | ${formatWholeKg(r.stockQty)} |`
    );
  }
  lines.push(
    `| **Total** | **${rows.length} row(s)** | — | — | — | — | **${formatWholeKg(totals.grey)}** | **${formatWholeKg(totals.recv)}** | **${formatWholeKg(totals.issued)}** | **${formatWholeKg(totals.stock)}** |`
  );
  return lines.join('\n');
}

export interface RaihanGreyYarnStockRow {
  physicalYarnCount: string;
  physicalYarnLot: string;
  spinner: string;
  bookingQty: number;
  yarnRequired: number;
  netReceived: number;
  netIssued: number;
  excessIssued: number;
  stockQty: number;
  issuedBalance: number;
}

export function buildGreyYarnStockTableMarkdown(rows: RaihanGreyYarnStockRow[]): string {
  if (rows.length === 0) return "Looks like there isn't any Grey Yarn Stock data for that.";

  const totals = rows.reduce(
    (acc, r) => ({
      booking: acc.booking + Math.round(r.bookingQty),
      req: acc.req + Math.round(r.yarnRequired),
      recv: acc.recv + Math.round(r.netReceived),
      issued: acc.issued + Math.round(r.netIssued),
      stock: acc.stock + Math.round(r.stockQty),
    }),
    { booking: 0, req: 0, recv: 0, issued: 0, stock: 0 }
  );

  // Order-level Excess Issued & Issue Balance must compare Order Totals
  // so split booking rows (Req > 0, Issued = 0) and lot rows (Req = 0, Issued > 0)
  // never create phantom excess or negative balance.
  const orderExcess =
    totals.req > 0 && totals.issued > totals.req ? totals.issued - totals.req : 0;
  const orderBal = totals.req > 0 ? Math.max(0, totals.req - totals.issued) : 0;
  const orderStock =
    totals.stock !== 0 ? totals.stock : Math.max(0, totals.recv - totals.issued);

  const fulfillmentPct = totals.req > 0 ? (totals.recv / totals.req) * 100 : 0;
  const issueProgressPct = totals.req > 0 ? (totals.issued / totals.req) * 100 : 0;

  const lines: string[] = [
    '| Physical Yarn Count | Physical Yarn Lot | Spinner | Booking Qty | Yarn Required | Net Received | Net Issued | Excess Issued | Stock Qty | Issue Balance |',
    '|---|---|---|---:|---:|---:|---:|---:|---:|---:|',
  ];
  for (const r of rows) {
    const rowExcess = orderExcess === 0 ? 0 : r.excessIssued;
    lines.push(
      `| ${r.physicalYarnCount || '—'} | ${r.physicalYarnLot || '—'} | ${r.spinner || '—'} | ${formatWholeKg(r.bookingQty)} | ${formatWholeKg(r.yarnRequired)} | ${formatWholeKg(r.netReceived)} | ${formatWholeKg(r.netIssued)} | ${formatWholeKg(rowExcess)} | ${formatWholeKg(r.stockQty)} | ${formatWholeKg(r.issuedBalance)} |`
    );
  }
  lines.push(
    `| **Total** | **${rows.length} lot(s)** | — | **${formatWholeKg(totals.booking)}** | **${formatWholeKg(totals.req)}** | **${formatWholeKg(totals.recv)}** | **${formatWholeKg(totals.issued)}** | **${formatWholeKg(orderExcess)}** | **${formatWholeKg(orderStock)}** | **${formatWholeKg(orderBal)}** |`
  );
  lines.push(
    '',
    '**Warehouse & Issue Analytics:**',
    `- **Warehouse Fulfillment %**: ${formatNum1(fulfillmentPct)}%`,
    `- **Floor Issue Progress %**: ${formatNum1(issueProgressPct)}%`,
    `- **Unissued Stock Available**: ${formatWholeKg(orderStock)} kg`,
    `- **Remaining Issue Balance**: ${formatWholeKg(orderBal)} kg`
  );
  return lines.join('\n');
}

export interface RaihanMonthlyUnitRow {
  unit: string;
  type: 'In-House' | 'Sub-Contact';
  productionKg: number;
  targetKg: number;
  efficiencyPct: number;
  activeDays: number;
  avgPerDayKg: number;
  shiftA: number;
  shiftB: number;
  shiftC: number;
  status: string;
}

export function buildMonthlyUnitSummaryMarkdown(
  title: string,
  rows: RaihanMonthlyUnitRow[]
): string {
  const inHouse = rows.filter((r) => r.type === 'In-House');
  const subContact = rows.filter((r) => r.type === 'Sub-Contact');

  const rollup = (list: RaihanMonthlyUnitRow[]) => {
    const prod = list.reduce((s, r) => s + r.productionKg, 0);
    const tgt = list.reduce((s, r) => s + r.targetKg, 0);
    const sA = list.reduce((s, r) => s + r.shiftA, 0);
    const sB = list.reduce((s, r) => s + r.shiftB, 0);
    const sC = list.reduce((s, r) => s + r.shiftC, 0);
    const days = list.length > 0 ? Math.max(...list.map((r) => r.activeDays)) : 0;
    const eff = tgt > 0 ? (prod / tgt) * 100 : 0;
    return { prod, tgt, sA, sB, sC, days, avg: days > 0 ? prod / days : 0, eff };
  };

  const ih = rollup(inHouse);
  const sc = rollup(subContact);
  const grandProd = ih.prod + sc.prod;
  const grandTgt = ih.tgt + sc.tgt;
  const grandEff = grandTgt > 0 ? (grandProd / grandTgt) * 100 : 0;
  const grandDays = Math.max(ih.days, sc.days);
  const scSharePct = grandProd > 0 ? (sc.prod / grandProd) * 100 : 0;

  const lines: string[] = [
    `Hey there! Raihan here! **${title}**`,
    '',
    '| Unit | Type | Production (kg) | Target (kg) | Efficiency | Active Days | Avg/Day | Shifts (A/B/C) | Status |',
    '|---|---|---:|---:|---:|---:|---:|---|---|',
  ];

  for (const r of [...inHouse, ...subContact]) {
    lines.push(
      `| ${r.unit} | ${r.type} | ${formatWholeKg(r.productionKg)} | ${formatWholeKg(r.targetKg)} | ${formatNum1(r.efficiencyPct)}% | ${r.activeDays} | ${formatWholeKg(r.avgPerDayKg)} | ${formatWholeKg(r.shiftA)} / ${formatWholeKg(r.shiftB)} / ${formatWholeKg(r.shiftC)} | ${r.status} |`
    );
  }

  lines.push(
    `| **In-House Subtotal** | In-House | **${formatWholeKg(ih.prod)}** | **${formatWholeKg(ih.tgt)}** | **${formatNum1(ih.eff)}%** | ${ih.days} | **${formatWholeKg(ih.avg)}** | ${formatWholeKg(ih.sA)} / ${formatWholeKg(ih.sB)} / ${formatWholeKg(ih.sC)} | — |`
  );
  if (subContact.length > 0) {
    lines.push(
      `| **Sub-Contact Subtotal** | Sub-Contact | **${formatWholeKg(sc.prod)}** | **${formatWholeKg(sc.tgt)}** | **${formatNum1(sc.eff)}%** | ${sc.days} | **${formatWholeKg(sc.avg)}** | ${formatWholeKg(sc.sA)} / ${formatWholeKg(sc.sB)} / ${formatWholeKg(sc.sC)} | ${formatNum1(scSharePct)}% share |`
    );
  }
  lines.push(
    `| **Grand Total** | All | **${formatWholeKg(grandProd)}** | **${formatWholeKg(grandTgt)}** | **${formatNum1(grandEff)}%** | ${grandDays} | **${formatWholeKg(grandDays > 0 ? grandProd / grandDays : 0)}** | ${formatWholeKg(ih.sA + sc.sA)} / ${formatWholeKg(ih.sB + sc.sB)} / ${formatWholeKg(ih.sC + sc.sC)} | Sub-Contact ${formatNum1(scSharePct)}% |`
  );

  return lines.join('\n');
}

export interface RaihanMissingUpdateRow {
  unit: string;
  missingDates: string[];
  missingDays: number;
  note?: string;
}

export function buildMissingUpdatesMarkdown(
  rangeLabel: string,
  rows: RaihanMissingUpdateRow[],
  preLaunchNote?: string
): string {
  const withMissing = rows.filter((r) => r.missingDays > 0);
  const fullyUpdated = rows.filter((r) => r.missingDays === 0 && !r.note);

  const lines: string[] = [
    `Hey there! Raihan here! Here is the **Datewise Missing Production Updates** audit (${rangeLabel}):`,
    '',
    '| Unit | Missing Dates | Missing Days |',
    '|---|---|---:|',
  ];

  for (const r of rows) {
    const datesText = r.note
      ? r.note
      : r.missingDays === 0
      ? 'Fully Updated'
      : r.missingDates.slice(0, 12).map(formatErpDateBst).join(', ') +
        (r.missingDates.length > 12 ? ` (+${r.missingDates.length - 12} more)` : '');
    lines.push(`| ${r.unit} | ${datesText} | ${r.note ? '—' : r.missingDays} |`);
  }

  lines.push('');
  if (fullyUpdated.length > 0) {
    lines.push(`**Fully Updated Units (${fullyUpdated.length}):** ${fullyUpdated.map((u) => u.unit).join(', ')}`);
  }
  if (withMissing.length === 0 && fullyUpdated.length > 0) {
    lines.push('All active units are completely updated for this ledger range.');
  }
  if (preLaunchNote) {
    lines.push(`- ${preLaunchNote}`);
  }
  return lines.join('\n');
}

// ============================================================================
// STRUCTURED SMART RESPONSE PAYLOAD
// ============================================================================

export interface RaihanSmartResponsePayload {
  handled: boolean;
  reply: string;
  orderData: KnittingStatusOrder | null;
  yarnAllocations: RaihanAllocatedYarnRow[];
  greyStockItems: RaihanGreyFabricStockRow[];
  greyYarnStockItems: RaihanGreyYarnStockRow[];
  greyYarnOrderGroup: GreyYarnOrderGroup | null;
  viewMode: RaihanViewMode;
  filterColor?: string | null;
  activeOrderNo?: string | null;
  sources: string[];
  followUps: string[];
  reportKind?: RaihanIntentKind;
  reportTitle?: string;
  reportData?: Record<string, unknown> | null;
  modelTier?: 'deterministic' | 'fast' | 'reasoning';
}

export function getTabStarterPrompts(activeTab?: string): string[] {
  switch (activeTab) {
    case 'production_ledger':
    case 'dashboard':
    case 'floor_dashboard':
    case 'management_dashboard':
      return [
        'Missing production updates last 30 days',
        'Monthly unit-by-unit production summary',
        '7-day trend & weighted momentum forecast',
        'Quality & secondary elements report',
        'Today floor production report',
        'Compare ESL-EXT-2 output vs 4,200 kg capacity',
      ];
    case 'grey_yarn_stock':
      return [
        'Global Grey Yarn Stock summary',
        'Global Grey Yarn Stock top 15 orders',
        'Check missing production updates',
        'Monthly unit-by-unit production summary',
      ];
    case 'grey_stock_summary':
      return [
        'Global Grey Fabric Stock summary',
        'Global Grey Yarn Stock summary',
        'Missing production updates last 30 days',
        '7-day trend & weighted momentum forecast',
      ];
    case 'yarn_allocations':
      return [
        'Global Yarn Allocation summary',
        'Global Grey Yarn Stock summary',
        'Monthly unit-by-unit production summary',
        'Missing production updates last 30 days',
      ];
    default:
      return [
        'Missing production updates last 30 days',
        'Monthly unit-by-unit production summary',
        '7-day trend & weighted momentum forecast',
        'Quality & secondary elements report',
        'Global Grey Yarn Stock summary',
        'Global Grey Fabric Stock summary',
      ];
  }
}
