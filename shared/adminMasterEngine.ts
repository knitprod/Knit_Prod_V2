// ============================================================================
// System Admin & Master Data Hub V2 — Canonical Rules, Seeds & Types
// Safe for both Node.js and browser bundles (zero DB secrets / globals).
// ============================================================================

import { EKL_MACHINE_COUNT, ESL_EXT_2_SPEC, canonicalizeUnitCode, isSubContactUnit } from './constants.ts';

export type AdminHubTab = 'units' | 'buyers' | 'users';
export type TabAccessLevel = 'Full Access' | 'View Only' | 'No Access';
export type UserAccountType = 'Admin' | 'General';
export type UserPermissionLevel = 'Read' | 'Read / Write' | 'Hide';
export type UserDepartment = 'Knitting' | 'Dyeing' | 'Finishing';
export type UserAccountStatus = 'Active' | 'Inactive';

export interface CanonicalUnitSeed {
  unitName: string;
  productionCapacity: number;
  totalMachine: number;
  avgProdPerMachine: number;
  targetEfficiency: number;
  displayOrder: number;
}

export const DEFAULT_FACTORY_UNITS: CanonicalUnitSeed[] = [
  { unitName: 'EKL', productionCapacity: 6350, totalMachine: EKL_MACHINE_COUNT, avgProdPerMachine: 230, targetEfficiency: 85, displayOrder: 1 },
  { unitName: 'EFL', productionCapacity: 16140, totalMachine: 66, avgProdPerMachine: 230, targetEfficiency: 85, displayOrder: 2 },
  { unitName: 'EFL-2', productionCapacity: 12320, totalMachine: 43, avgProdPerMachine: 280, targetEfficiency: 85, displayOrder: 3 },
  { unitName: 'Auto Stripe', productionCapacity: 1000, totalMachine: 10, avgProdPerMachine: 120, targetEfficiency: 85, displayOrder: 4 },
  { unitName: 'EFL-Extension', productionCapacity: 6620, totalMachine: 38, avgProdPerMachine: 180, targetEfficiency: 85, displayOrder: 5 },
  { unitName: 'ESL-Extension', productionCapacity: 7570, totalMachine: 36, avgProdPerMachine: 200, targetEfficiency: 85, displayOrder: 6 },
  { unitName: ESL_EXT_2_SPEC.code, productionCapacity: ESL_EXT_2_SPEC.dailyCapacityKg, totalMachine: ESL_EXT_2_SPEC.machines, avgProdPerMachine: ESL_EXT_2_SPEC.avgKgPerMachine, targetEfficiency: 85, displayOrder: 7 },
];

export const SUB_CONTACT_FALLBACK_UNIT = {
  unitName: 'Sub-Contact',
  totalMachine: 153,
};

export const DEFAULT_BUYERS: string[] = [
  'H&M',
  'C&A',
  'Marks & Spencer',
  'Zara',
  'Next',
  'S.Oliver',
  'Kiabi',
  'Primark',
  'Bestseller',
  'Aldi',
  'Lidl',
  'Tesco',
  'Puma',
  'Decathlon',
  'Gap',
  'Tommy Hilfiger',
];

export const USER_DEPARTMENTS: UserDepartment[] = ['Knitting', 'Dyeing', 'Finishing'];

export const USER_DESIGNATIONS: string[] = [
  'GM',
  'DGM',
  'AGM',
  'Senior Manager',
  'Manager',
  'Deputy Manager',
  'Assistant Manager',
  'Senior Executive',
  'Executive',
  'Senior Officer',
  'Officer',
  'Assistant Officer',
];

export const USER_PERMISSION_LEVELS: UserPermissionLevel[] = ['Read', 'Read / Write', 'Hide'];

export interface PermissionTabDef {
  id: string;
  label: string;
  group: string;
}

export const PERMISSION_TABS: PermissionTabDef[] = [
  { id: 'Dashboard', label: 'Dashboard', group: 'Overview' },
  { id: 'Production Ledger', label: 'Production Ledger', group: 'Production' },
  { id: 'Floor Dashboard', label: 'Floor Dashboard', group: 'Dashboards' },
  { id: 'Management Dashboard', label: 'Management Dashboard', group: 'Dashboards' },
  { id: 'Reports', label: 'Reports', group: 'Analytics' },
  { id: 'Plan Order Followup', label: 'Plan Order Followup', group: 'Planning & OTD' },
  { id: 'Order OTD Status', label: 'Order OTD Status', group: 'Planning & OTD' },
  { id: 'Team Leader OTD Status', label: 'Team Leader OTD Status', group: 'Planning & OTD' },
  { id: 'Buyerwise OTD Status', label: 'Buyerwise OTD Status', group: 'Planning & OTD' },
  { id: 'Orderwise OTD Status', label: 'Orderwise OTD Status', group: 'Planning & OTD' },
  { id: 'Knitting Status', label: 'Knitting Status', group: 'Knitting' },
  { id: 'Running Orders', label: 'Running Orders', group: 'Knitting' },
  { id: 'Textile Close By PMC', label: 'Textile Close By PMC', group: 'Knitting' },
  { id: 'Grey Stock Summary', label: 'Grey Stock Summary', group: 'Inventory' },
  { id: 'Grey Yarn Stock Summary', label: 'Grey Yarn Stock Summary', group: 'Inventory' },
  { id: 'Yarn Allocation', label: 'Yarn Allocation', group: 'Inventory' },
  { id: 'User Management', label: 'User Management', group: 'Administration' },
  { id: 'Database Connection', label: 'Database Connection', group: 'Administration' },
  { id: 'Settings', label: 'Settings', group: 'Administration' },
];

export interface FactoryUnitRecord {
  id: string;
  unitName: string;
  unitType: 'In-House' | 'Sub-Contact';
  productionCapacity: number;
  totalMachine: number;
  avgProdPerMachine: number;
  calculativeCapacity80: number;
  sharePct: number;
  targetEfficiency: number;
  displayOrder: number;
  updatedAt: string | null;
}

export interface BuyerRecord {
  id: string;
  buyerName: string;
  status: 'Active' | 'Inactive';
  assignedUserCount: number;
  assignedUserNames: string[];
  contactPerson: string;
  contactEmail: string;
  contactPhone: string;
  updatedAt: string | null;
}

export interface SanitizedUserRecord {
  id: string;
  uid: string;
  userName: string;
  userType: UserAccountType;
  isSuperAdmin: boolean;
  designation: string;
  department: string;
  joiningDate: string;
  status: UserAccountStatus;
  email: string;
  phone: string;
  address: string;
  city: string;
  country: string;
  permission: UserPermissionLevel;
  assignedUnits: string[];
  assignedBuyers: string[];
  allowedTabs: string[];
  tabPermissions: Record<string, TabAccessLevel>;
  forcePasswordReset: boolean;
  twoFactorEnabled: boolean;
  lastLogin: string | null;
  updatedAt: string | null;
}

export interface UnitsHubPayload {
  units: FactoryUnitRecord[];
  summary: {
    totalUnits: number;
    totalMachines: number;
    targetDailyCapacity: number;
    calculativeCapacity80: number;
  };
  assignableUnitNames: string[];
  permissions: {
    canMutate: boolean;
    isAdmin: boolean;
  };
  lastSyncedAt: string;
}

export interface BuyersHubPayload {
  buyers: BuyerRecord[];
  summary: {
    totalBuyers: number;
    activeBuyers: number;
    totalAssignedLinks: number;
  };
  permissions: {
    canMutate: boolean;
    isAdmin: boolean;
  };
  lastSyncedAt: string;
}

export interface UsersHubPayload {
  users: SanitizedUserRecord[];
  summary: {
    totalUsers: number;
    activeUsers: number;
    adminUsers: number;
    inactiveUsers: number;
  };
  availableUnits: string[];
  availableBuyers: string[];
  permissions: {
    canManageUsers: boolean;
    isSuperAdmin: boolean;
    currentUserId: string;
  };
  lastSyncedAt: string;
}

export function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

/**
 * Normalizes unit names for storage & deduplication:
 * - Maps legacy ESL-EXT-1 aliases strictly to ESL-EXT-2
 * - Preserves friendly casing for known canonical units
 */
export function normalizeMasterUnitName(raw: string | null | undefined): string {
  const trimmed = String(raw ?? '').trim().replace(/\s+/g, ' ');
  if (!trimmed) return '';
  const canon = canonicalizeUnitCode(trimmed);
  if (canon === ESL_EXT_2_SPEC.code) return ESL_EXT_2_SPEC.code;
  if (canon === 'EKL') return 'EKL';
  if (canon === 'EFL') return 'EFL';
  if (canon === 'EFL-2') return 'EFL-2';
  if (canon === 'AUTO STRIPE') return 'Auto Stripe';
  if (canon === 'EFL-EXTENSION') return 'EFL-Extension';
  if (canon === 'ESL-EXTENSION') return 'ESL-Extension';
  if (isSubContactUnit(trimmed)) return 'Sub-Contact';
  return trimmed;
}

export function unitUniquenessKey(raw: string | null | undefined): string {
  return normalizeMasterUnitName(raw).toLowerCase();
}

export function normalizeEklMachines(unitName: string, machines: number): number {
  if (unitUniquenessKey(unitName) === 'ekl') {
    return EKL_MACHINE_COUNT;
  }
  return machines;
}

export function calcCapacity80(totalMachine: number, avgProdPerMachine: number): number {
  const mc = Number.isFinite(totalMachine) ? Math.max(0, totalMachine) : 0;
  const avg = Number.isFinite(avgProdPerMachine) ? Math.max(0, avgProdPerMachine) : 0;
  return round2(mc * 0.8 * avg);
}

export function suggestAvgProdPerMachine(capacity: number, totalMachine: number): number {
  if (!Number.isFinite(capacity) || !Number.isFinite(totalMachine) || totalMachine <= 0) return 0;
  return round2(capacity / totalMachine);
}

export function buyerUniquenessKey(raw: string | null | undefined): string {
  return String(raw ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function extractBuyerNameFromRow(row: Record<string, unknown>): string {
  const raw =
    row.buyer_name ??
    row.buyerName ??
    row.name ??
    row.label ??
    '';
  return String(raw).trim().replace(/\s+/g, ' ');
}

export function getInitials(name: string): string {
  const cleaned = String(name ?? '').trim();
  if (!cleaned) return 'NA';
  const parts = cleaned.split(/[\s\-&/]+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
}

export function evaluatePasswordStrength(password: string): {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  checks: {
    min6: boolean;
    min10: boolean;
    upperAndDigit: boolean;
    special: boolean;
  };
} {
  const checks = {
    min6: password.length >= 6,
    min10: password.length >= 10,
    upperAndDigit: /[A-Z]/.test(password) && /\d/.test(password),
    special: /[^A-Za-z0-9]/.test(password),
  };
  let s = 0;
  if (checks.min6) s++;
  if (checks.min10) s++;
  if (checks.upperAndDigit) s++;
  if (checks.special) s++;
  const score = Math.min(4, s) as 0 | 1 | 2 | 3 | 4;
  const label =
    password.length === 0
      ? 'Not entered'
      : score <= 1
      ? 'Weak'
      : score === 2
      ? 'Fair'
      : score === 3
      ? 'Strong'
      : 'Very Strong';
  return { score, label, checks };
}
