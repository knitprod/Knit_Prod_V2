export type YarnAllocColId =
  | 'fabricShade'
  | 'fabricsType'
  | 'fabricGsm'
  | 'yarnRequired'
  | 'lotRef'
  | 'allocatedYarn'
  | 'lotNo'
  | 'spinnersName'
  | 'allocationStatus'
  | 'yarnStockStatus'
  | 'yarnDeliveryStatus'
  | 'proposedAllocationDate'
  | 'allocationDateRange'
  | 'allocationNo'
  | 'yarnRqQty'
  | 'allocatedQty'
  | 'balance'
  | 'remarks';

export interface YarnAllocColumnDef {
  id: YarnAllocColId;
  label: string;
  defaultWidth: number;
  minWidth: number;
  align: 'left' | 'right';
  locked?: boolean;
  mono?: boolean;
  numeric?: boolean;
}

// Exact 18 Layer 2 columns in required display order ("Fabric Shade" renamed to "Color")
export const YARN_ALLOC_L2_COLUMNS: YarnAllocColumnDef[] = [
  { id: 'fabricShade', label: 'Color', defaultWidth: 150, minWidth: 110, align: 'left', locked: true },
  { id: 'fabricsType', label: 'Fabrics Type', defaultWidth: 170, minWidth: 110, align: 'left' },
  { id: 'fabricGsm', label: 'Fabric GSM', defaultWidth: 92, minWidth: 72, align: 'left' },
  { id: 'yarnRequired', label: 'Yarn Required', defaultWidth: 210, minWidth: 120, align: 'left' },
  { id: 'lotRef', label: 'Lot Ref', defaultWidth: 120, minWidth: 80, align: 'left' },
  { id: 'allocatedYarn', label: 'Allocated Yarn', defaultWidth: 210, minWidth: 120, align: 'left' },
  { id: 'lotNo', label: 'Lot #', defaultWidth: 125, minWidth: 85, align: 'left', mono: true },
  { id: 'spinnersName', label: "Spinner's Name", defaultWidth: 170, minWidth: 110, align: 'left' },
  { id: 'allocationStatus', label: 'Allocation Status', defaultWidth: 132, minWidth: 100, align: 'left' },
  { id: 'yarnStockStatus', label: 'Yarn Stock Status', defaultWidth: 136, minWidth: 100, align: 'left' },
  { id: 'yarnDeliveryStatus', label: 'Yarn Delivery Status', defaultWidth: 140, minWidth: 100, align: 'left' },
  { id: 'proposedAllocationDate', label: 'Proposed Allocation Date', defaultWidth: 140, minWidth: 105, align: 'left' },
  { id: 'allocationDateRange', label: 'Allocation Start Date to End Date', defaultWidth: 195, minWidth: 130, align: 'left' },
  { id: 'allocationNo', label: 'Allocation No', defaultWidth: 128, minWidth: 90, align: 'left', mono: true },
  { id: 'yarnRqQty', label: 'Yarn Rq Qty', defaultWidth: 115, minWidth: 90, align: 'right', numeric: true },
  { id: 'allocatedQty', label: 'Allocated Qty', defaultWidth: 115, minWidth: 90, align: 'right', numeric: true },
  { id: 'balance', label: 'Balance', defaultWidth: 110, minWidth: 85, align: 'right', numeric: true },
  { id: 'remarks', label: 'Remarks', defaultWidth: 185, minWidth: 110, align: 'left' },
];

export interface YarnAllocLayoutPrefs {
  hiddenCols: YarnAllocColId[];
  widths: Partial<Record<YarnAllocColId, number>>;
  wrapText: boolean;
}

export const DEFAULT_LAYOUT_PREFS: YarnAllocLayoutPrefs = {
  hiddenCols: [],
  widths: {},
  wrapText: false,
};

function storageKey(userId: string | undefined): string {
  return `ui_cols_yarn_alloc_${(userId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_')}`;
}

export function loadYarnAllocLayoutPrefs(userId: string | undefined): YarnAllocLayoutPrefs {
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (!raw) return DEFAULT_LAYOUT_PREFS;
    const parsed = JSON.parse(raw) as Partial<YarnAllocLayoutPrefs>;
    const validIds = new Set(YARN_ALLOC_L2_COLUMNS.map((c) => c.id));
    const hiddenCols = Array.isArray(parsed.hiddenCols)
      ? parsed.hiddenCols.filter((id): id is YarnAllocColId => validIds.has(id) && id !== 'fabricShade')
      : [];
    const widths: Partial<Record<YarnAllocColId, number>> = {};
    if (parsed.widths && typeof parsed.widths === 'object') {
      for (const [k, v] of Object.entries(parsed.widths)) {
        if (validIds.has(k as YarnAllocColId) && typeof v === 'number' && Number.isFinite(v)) {
          widths[k as YarnAllocColId] = Math.min(480, Math.max(64, Math.round(v)));
        }
      }
    }
    return {
      hiddenCols,
      widths,
      wrapText: Boolean(parsed.wrapText),
    };
  } catch {
    return DEFAULT_LAYOUT_PREFS;
  }
}

export function saveYarnAllocLayoutPrefs(
  userId: string | undefined,
  prefs: YarnAllocLayoutPrefs
): void {
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}
