import { useEffect, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import {
  buildPmcImportPlan,
  buildRunningOrdersImportPlan,
  type ImportConflict,
} from '../../../shared/knittingStatusEngine.ts';
import { apiFetch } from '../../lib/api.ts';

interface KnittingExcelImportModalProps {
  open: boolean;
  mode: 'running' | 'pmc';
  onClose: () => void;
  onImported: (message: string) => void;
}

interface PreviewSummary {
  fileName: string;
  sheetName: string;
  sheetNames: string[];
  headerRowIdx: number;
  rawRowCount: number;
  uniqueOrderCount: number;
  lineCount: number;
  skippedCount: number;
  conflicts: ImportConflict[];
  compactRows: Array<Record<string, unknown>>;
}

interface ImportResult {
  inserted: number;
  updated?: number;
  replaced?: number;
  failed?: number;
  firstError?: string;
  skippedDuplicates?: number;
  uniqueOrders: number;
  totalItems?: number;
  conflicts?: ImportConflict[];
}

const RUNNING_FIELD_MAP: Array<[string, string[]]> = [
  ['order_no', ['order_no', 'Order No.', 'Order No', 'Order Number', 'EWO']],
  ['buyer_name', ['buyer_name', 'Buyer Name', 'Buyer']],
  ['team_leader', ['team_leader', 'Team Leader', 'Leader', 'TL']],
  ['color', ['color', 'Color', 'Colour']],
  ['mc_type', ['mc_type', 'M/C Type', 'MC Type', 'Machine Type']],
  ['fab_type', ['fab_type', 'Fab. Type', 'Fab Type', 'Fabrication', 'Fabric Type']],
  ['fgsm', ['fgsm', 'FGSM', 'GSM']],
  ['f_width', ['f_width', 'F. Width', 'F Width', 'Width']],
  ['yarn_count', ['yarn_count', 'Yarn Count', 'ActualCount', 'Actual Count']],
  ['gauge_dia', ['gauge_dia', 'Gauge & Dia', 'Gauge Dia']],
  ['pmc_knit_start', ['pmc_knit_start', 'PMC Knit Start', 'Knit Start Plan', 'PMC K-START', 'PMC K-Start', 'PMC Start', 'PMC Start Date', 'pmc_k_start']],
  ['actual_knit_start', ['actual_knit_start', 'Actual Knit Start', 'A. Knit Start', 'A. Knit Star', 'A Knit Start', 'Actual Start', 'Actual Start Date', 'Knit Start', 'knit_start_date', 'a_knit_start']],
  ['pmc_knit_end', ['pmc_knit_end', 'PMC Knit End', 'Knit End Plan', 'PMC K-END', 'PMC K-End', 'PMC End', 'PMC End Date', 'pmc_k_end']],
  ['actual_knit_end', ['actual_knit_end', 'Actual Knit End', 'Last Knit', 'Last Knit Date', 'Last Production Date', 'Last Production', 'Last Prod Date', 'Actual End', 'Actual End Date', 'Knit End', 'knit_end_date', 'last_knit', 'last_knit_date']],
  ['start_otd', ['start_otd', 'Start OTD', 'knit_start_otd']],
  ['end_otd', ['end_otd', 'End OTD', 'knit_end_otd']],
  ['req_qty', ['req_qty', 'Req. Qty', 'Req. Qty (Kg)', 'Req QTY', 'Required QTY']],
  ['grey_qty', ['grey_qty', 'Grey Qty', 'Grey Qty (Kg)', 'Grey QTY']],
  ['production', ['production', 'Production', 'Production (Kg)', 'Prod Qty']],
  ['hold', ['hold', 'Hold']],
  ['reject', ['reject', 'Reject']],
  ['itm_qty', ['itm_qty', 'ITM QTY', 'ITM Qty']],
  ['knit_balance', ['knit_balance', 'Knit Balance', 'Knit Balance (Kg)', 'Knit Bal']],
  ['production_unit', ['production_unit', 'Production Unit', 'Unit']],
  ['avg_prod_per_day', ['avg_prod_per_day', 'Avg. Prod/Day', 'Avg Prod/Day']],
  ['remarks', ['remarks', 'Remarks', 'Note']],
];

const PMC_FIELD_MAP: Array<[string, string[]]> = [
  ['status', ['status', 'Status']],
  ['order_no', ['order_no', 'Order No.', 'Order No', 'Order Number']],
  ['buyer_name', ['buyer_name', 'Buyer Name', 'Buyer']],
  ['team_leader', ['team_leader', 'Team Leader', 'Leader']],
  ['fgsm', ['fgsm', 'FGSM', 'GSM']],
  ['f_width', ['f_width', 'F. Width', 'F.Width', 'Width']],
  ['color', ['color', 'Color', 'Colour']],
  ['fab_type', ['fab_type', 'Fab. Type', 'Fab Type', 'Fabrication']],
  ['req_qty', ['req_qty', 'Req QTY', 'Req. Qty', 'Required QTY']],
  ['grey_qty', ['grey_qty', 'Grey QTY', 'Grey Qty']],
  ['production', ['production', 'Production', 'Prod Qty']],
  ['knit_bal', ['knit_bal', 'Knit Bal', 'Knit Balance', 'knit_balance']],
  ['closed_date', ['closed_date', 'Closed Date', 'Close Date']],
  ['remarks', ['remarks', 'Remarks']],
];

const RUNNING_EXPECTED_LABELS = [
  'Order No.', 'Buyer Name', 'Team Leader', 'Color', 'M/C Type', 'Fab. Type',
  'FGSM', 'F. Width', 'Yarn Count', 'Gauge & Dia', 'Req. Qty', 'Grey Qty', 'Production', 'Knit Balance',
];

const PMC_EXPECTED_LABELS = [
  'Status', 'Order No.', 'Buyer Name', 'Team Leader', 'FGSM', 'F. Width',
  'Color', 'Fab. Type', 'Req QTY', 'Grey QTY', 'Production', 'Knit Bal',
];

function normHeader(v: unknown): string {
  return String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function detectHeaderRow(matrix: unknown[][], fieldMap: Array<[string, string[]]>): number {
  const candidates = new Set<string>();
  for (const [, aliases] of fieldMap) {
    for (const a of aliases) candidates.add(normHeader(a));
  }
  let bestRow = 0;
  let bestScore = -1;
  for (let r = 0; r < Math.min(20, matrix.length); r++) {
    const cells = matrix[r] ?? [];
    let score = 0;
    for (const cell of cells) {
      const n = normHeader(cell);
      if (n && candidates.has(n)) score++;
    }
    if (score > bestScore) {
      bestScore = score;
      bestRow = r;
    }
  }
  return bestScore > 0 ? bestRow : 0;
}

function compactMatrixRow(
  headers: string[],
  cells: unknown[],
  fieldMap: Array<[string, string[]]>
): Record<string, unknown> {
  const normHeaders = headers.map((h) => normHeader(h));
  const out: Record<string, unknown> = {};
  for (const [target, candidates] of fieldMap) {
    for (const cand of candidates) {
      const ck = normHeader(cand);
      const colIdx = normHeaders.findIndex((h) => h === ck);
      if (colIdx >= 0) {
        const val = cells[colIdx];
        if (val !== '' && val !== null && val !== undefined) {
          out[target] = val;
          break;
        }
      }
    }
  }
  return out;
}

export function KnittingExcelImportModal({
  open,
  mode,
  onClose,
  onImported,
}: KnittingExcelImportModalProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const workbookRef = useRef<XLSX.WorkBook | null>(null);
  const fileNameRef = useRef<string>('');

  const [importMode, setImportMode] = useState<'replace' | 'merge'>('replace');
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [preview, setPreview] = useState<PreviewSummary | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);

  // Reset modal state ONLY when the modal opens or switches between running/pmc
  useEffect(() => {
    if (!open) return;
    setPreview(null);
    setResult(null);
    setError('');
    setProgress(0);
    setConfirmReplace(false);
    setImportMode('replace');
    workbookRef.current = null;
    fileNameRef.current = '';
    if (inputRef.current) inputRef.current.value = '';
  }, [open, mode]);

  // Separate Escape-key listener so uploading/onClose changes NEVER reset state
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !uploading) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, uploading, onClose]);

  if (!open) return null;

  const parseSheet = (wb: XLSX.WorkBook, sheetName: string): PreviewSummary => {
    const ws = wb.Sheets[sheetName];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: '',
      blankrows: true,
      raw: true,
    });
    const fieldMap = mode === 'running' ? RUNNING_FIELD_MAP : PMC_FIELD_MAP;
    const headerRowIdx = detectHeaderRow(matrix, fieldMap);
    const headers = (matrix[headerRowIdx] ?? []).map((h) => String(h ?? '').trim());

    const compactRows: Array<Record<string, unknown>> = [];
    for (let r = headerRowIdx + 1; r < matrix.length; r++) {
      const cells = matrix[r] ?? [];
      if (!cells.some((c) => String(c ?? '').trim() !== '')) continue;
      compactRows.push(compactMatrixRow(headers, cells, fieldMap));
    }

    if (compactRows.length === 0) {
      throw new Error(`No data rows found in sheet "${sheetName}".`);
    }

    if (mode === 'running') {
      const plan = buildRunningOrdersImportPlan(compactRows);
      if (plan.uniqueOrderCount === 0) {
        const sampleHeaders = headers.filter(Boolean).slice(0, 12).join(', ');
        throw new Error(
          `No valid "Order No." values found in "${sheetName}". Detected headers: ${sampleHeaders || 'none'}`
        );
      }
      return {
        fileName: fileNameRef.current,
        sheetName,
        sheetNames: wb.SheetNames,
        headerRowIdx,
        rawRowCount: compactRows.length,
        uniqueOrderCount: plan.uniqueOrderCount,
        lineCount: plan.totalItemCount,
        skippedCount: Math.max(0, compactRows.length - plan.totalItemCount) + plan.conflicts.length,
        conflicts: plan.conflicts,
        compactRows,
      };
    }

    const plan = buildPmcImportPlan(compactRows);
    if (plan.uniqueOrderCount === 0) {
      const sampleHeaders = headers.filter(Boolean).slice(0, 12).join(', ');
      throw new Error(
        `No valid "Order No." values found in "${sheetName}". Detected headers: ${sampleHeaders || 'none'}`
      );
    }
    return {
      fileName: fileNameRef.current,
      sheetName,
      sheetNames: wb.SheetNames,
      headerRowIdx,
      rawRowCount: compactRows.length,
      uniqueOrderCount: plan.uniqueOrderCount,
      lineCount: plan.totalLineCount,
      skippedCount: plan.conflicts.length,
      conflicts: plan.conflicts,
      compactRows,
    };
  };

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setResult(null);
    setConfirmReplace(false);
    setProgress(0);

    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array', cellDates: false });
      if (wb.SheetNames.length === 0) {
        setError('This workbook contains no readable worksheets.');
        return;
      }
      workbookRef.current = wb;
      fileNameRef.current = file.name;

      // Auto-select detail sheet if importing a multi-sheet Running Orders workbook
      const preferred =
        mode === 'running'
          ? wb.SheetNames.find((n) => /fabric detail|layer 2|detail/i.test(n)) ?? wb.SheetNames[0]
          : wb.SheetNames[0];

      setPreview(parseSheet(wb, preferred));
    } catch (err) {
      setPreview(null);
      workbookRef.current = null;
      setError(err instanceof Error ? err.message : 'Unable to parse Excel file.');
    }
  };

  const handleSwitchSheet = (sheetName: string) => {
    if (!workbookRef.current) return;
    setError('');
    setResult(null);
    setConfirmReplace(false);
    try {
      setPreview(parseSheet(workbookRef.current, sheetName));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read selected sheet.');
    }
  };

  const handleSubmit = async () => {
    if (!preview || preview.lineCount === 0) return;
    if (importMode === 'replace' && !confirmReplace) {
      setConfirmReplace(true);
      return;
    }

    setUploading(true);
    setError('');
    setResult(null);
    setProgress(22);

    const timer = window.setInterval(() => {
      setProgress((p) => (p < 88 ? p + 7 : p));
    }, 350);

    try {
      const endpoint =
        mode === 'running'
          ? '/api/knitting-status/running-orders/import'
          : '/api/knitting-status/pmc/import';

      const res = await apiFetch<ImportResult>(endpoint, {
        method: 'POST',
        body: JSON.stringify({
          mode: importMode,
          rows: preview.compactRows,
        }),
      });
      setProgress(100);
      setResult(res);
      setConfirmReplace(false);
      const summary = `Imported ${res.uniqueOrders.toLocaleString('en-US')} unique orders (${res.inserted.toLocaleString('en-US')} inserted, ${(res.updated ?? 0).toLocaleString('en-US')} updated).`;
      onImported(summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Excel upload failed.');
      setProgress(0);
    } finally {
      window.clearInterval(timer);
      setUploading(false);
    }
  };

  const expectedHeaders = mode === 'running' ? RUNNING_EXPECTED_LABELS : PMC_EXPECTED_LABELS;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Upload Excel for ${mode === 'running' ? 'Running Orders' : 'Textile Close By PMC'}`}
      onClick={(e) => {
        if (e.target === e.currentTarget && !uploading) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Upload Excel — {mode === 'running' ? 'Running Orders' : 'Textile Close By PMC'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Auto-detects header row (top 20 rows), groups unique Order No., flags duplicates.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={uploading}
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-40 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-auto p-5 text-xs">
          {/* Import Mode Selector */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              disabled={uploading}
              onClick={() => {
                setImportMode('replace');
                setConfirmReplace(false);
              }}
              className={`rounded-lg border p-3 text-left transition-colors ${
                importMode === 'replace'
                  ? 'border-blue-500 bg-blue-50/70 dark:border-blue-500/60 dark:bg-blue-500/10'
                  : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/50 dark:hover:bg-slate-800'
              }`}
            >
              <div className="font-semibold text-slate-900 dark:text-slate-100">Replace Dataset</div>
              <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Inserts new records safely first, then removes previous rows only after upload succeeds.
              </div>
            </button>
            <button
              type="button"
              disabled={uploading}
              onClick={() => {
                setImportMode('merge');
                setConfirmReplace(false);
              }}
              className={`rounded-lg border p-3 text-left transition-colors ${
                importMode === 'merge'
                  ? 'border-blue-500 bg-blue-50/70 dark:border-blue-500/60 dark:bg-blue-500/10'
                  : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/50 dark:hover:bg-slate-800'
              }`}
            >
              <div className="font-semibold text-slate-900 dark:text-slate-100">Merge Data</div>
              <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Updates matching existing records and inserts new rows without deleting other data.
              </div>
            </button>
          </div>

          {/* File Picker */}
          <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-5 text-center dark:border-slate-700 dark:bg-slate-800/30">
            <Upload className="mx-auto h-6 w-6 text-slate-400" />
            <p className="mt-2 font-medium text-slate-700 dark:text-slate-200">
              Select an Excel workbook (.xlsx, .xls, or .csv)
            </p>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Expected columns: {expectedHeaders.join(', ')}
            </p>
            <div className="mt-3">
              <input
                ref={inputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                disabled={uploading}
                onChange={(e) => void handleFileChange(e.target.files?.[0])}
                className="text-xs text-slate-600 file:mr-3 file:rounded-md file:border file:border-slate-300 file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-slate-700 hover:file:bg-slate-100 dark:text-slate-300 dark:file:border-slate-600 dark:file:bg-slate-800 dark:file:text-slate-100"
              />
            </div>
          </div>

          {/* Preview Summary */}
          {preview && (
            <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/60">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  {preview.fileName}
                </div>
                {preview.sheetNames.length > 1 && (
                  <label className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>Worksheet:</span>
                    <select
                      value={preview.sheetName}
                      disabled={uploading}
                      onChange={(e) => handleSwitchSheet(e.target.value)}
                      className="rounded border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      {preview.sheetNames.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-md bg-slate-50 px-3 py-2 dark:bg-slate-800/70">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Header Row</div>
                  <div className="font-bold text-slate-900 tabular-nums dark:text-slate-100">
                    Row {preview.headerRowIdx + 1}
                  </div>
                </div>
                <div className="rounded-md bg-slate-50 px-3 py-2 dark:bg-slate-800/70">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Valid Rows</div>
                  <div className="font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                    {preview.lineCount.toLocaleString('en-US')}
                  </div>
                </div>
                <div className="rounded-md bg-slate-50 px-3 py-2 dark:bg-slate-800/70">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Unique Orders</div>
                  <div className="font-bold text-blue-700 tabular-nums dark:text-blue-400">
                    {preview.uniqueOrderCount.toLocaleString('en-US')}
                  </div>
                </div>
                <div className="rounded-md bg-slate-50 px-3 py-2 dark:bg-slate-800/70">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Conflicts / Skipped</div>
                  <div className="font-bold text-slate-700 tabular-nums dark:text-slate-300">
                    {preview.conflicts.length.toLocaleString('en-US')}
                  </div>
                </div>
              </div>

              {preview.conflicts.length > 0 && (
                <div className="rounded-md border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                  <div className="font-semibold">
                    {preview.conflicts.length} pre-flight conflict{preview.conflicts.length === 1 ? '' : 's'} will be skipped:
                  </div>
                  <ul className="mt-1 max-h-24 space-y-0.5 overflow-auto">
                    {preview.conflicts.slice(0, 10).map((c, i) => (
                      <li key={`${c.rowIndex}-${i}`}>
                        Row {c.rowIndex} ({c.orderNo}): {c.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Progress */}
          {uploading && (
            <div className="space-y-1.5 rounded-lg border border-blue-200 bg-blue-50/70 px-4 py-3 dark:border-blue-500/30 dark:bg-blue-500/10">
              <div className="flex items-center justify-between text-xs font-medium text-blue-800 dark:text-blue-300">
                <span className="flex items-center gap-2">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Uploading {(preview?.uniqueOrderCount ?? 0).toLocaleString('en-US')} unique orders to database...
                </span>
                <span className="tabular-nums">{progress}%</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-blue-200/70 dark:bg-blue-900/50">
                <div
                  className="h-full rounded-full bg-blue-600 transition-all duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {/* Confirm Replace Banner */}
          {confirmReplace && !uploading && !result && (
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="text-xs">
                <div className="font-semibold">Confirm dataset replacement</div>
                <p className="mt-0.5 text-[11px] opacity-90">
                  Clicking <strong>Confirm & Replace</strong> will sync all{' '}
                  {(preview?.uniqueOrderCount ?? 0).toLocaleString('en-US')} unique orders (
                  {(preview?.lineCount ?? 0).toLocaleString('en-US')} lines) first and remove obsolete records only after upload succeeds.
                </p>
              </div>
            </div>
          )}

          {/* Error Banner */}
          {error && (
            <div className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <div className="break-words text-xs font-medium">{error}</div>
            </div>
          )}

          {/* Success Banner */}
          {result && (
            <div
              className={`flex items-start gap-2.5 rounded-lg border px-4 py-3 ${
                result.failed && result.failed > 0
                  ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200'
              }`}
            >
              {result.failed && result.failed > 0 ? (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              )}
              <div className="text-xs">
                <div className="font-semibold">
                  {result.failed && result.failed > 0
                    ? 'Import completed with warnings'
                    : 'Import completed successfully'}
                </div>
                <p className="mt-0.5 tabular-nums">
                  Inserted <strong>{result.inserted.toLocaleString('en-US')}</strong> rows
                  {typeof result.updated === 'number' && result.updated > 0
                    ? `, updated ${result.updated.toLocaleString('en-US')} matching rows`
                    : ''}
                  {typeof result.replaced === 'number' && result.replaced > 0
                    ? ` (replaced ${result.replaced.toLocaleString('en-US')} previous rows)`
                    : ''}
                  {' '}across <strong>{result.uniqueOrders.toLocaleString('en-US')}</strong> unique orders.
                </p>
                {result.failed && result.failed > 0 && (
                  <p className="mt-1 text-[11px] text-rose-700 dark:text-rose-300">
                    {result.failed} row(s) failed{result.firstError ? `: ${result.firstError}` : '.'}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50/70 px-5 py-3 dark:border-slate-800 dark:bg-slate-900/60">
          <button
            type="button"
            disabled={uploading}
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {result ? 'Done' : 'Cancel'}
          </button>
          {!result && (
            <button
              type="button"
              disabled={uploading || !preview || preview.lineCount === 0}
              onClick={() => void handleSubmit()}
              className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white transition-colors disabled:opacity-40 ${
                confirmReplace
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : 'bg-[#0f2942] hover:bg-[#173b5e] dark:bg-blue-600 dark:hover:bg-blue-500'
              }`}
            >
              {uploading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              {confirmReplace
                ? 'Confirm & Replace'
                : importMode === 'replace'
                ? 'Replace Dataset'
                : 'Merge Data'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
