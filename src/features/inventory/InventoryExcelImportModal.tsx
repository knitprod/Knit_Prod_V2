import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  GREY_FABRIC_IMPORT_HEADERS,
  GREY_YARN_TEMPLATE_HEADERS,
  parseGreyFabricMatrix,
  parseGreyYarnMatrix,
  type InventorySubTab,
  type ParsedFabricImportRow,
  type ParsedYarnImportRow,
} from '../../../shared/inventoryEngine.ts';
import { apiFetch } from '../../lib/api.ts';

interface PreviewState {
  fileName: string;
  sheetName: string;
  sheetNames: string[];
  headerRowIdx: number;
  detectedHeaders: string[];
  customColumns: string[];
  skippedRows: number;
  orderCount: number;
  fabricRows?: ParsedFabricImportRow[];
  yarnRows?: ParsedYarnImportRow[];
}

export function InventoryExcelImportModal({
  open,
  mode,
  onClose,
  onSuccess,
}: {
  open: boolean;
  mode: InventorySubTab;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const workbookRef = useRef<XLSX.WorkBook | null>(null);
  const fileNameRef = useRef('');

  const [importMode, setImportMode] = useState<'replace' | 'merge'>('replace');
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<{ inserted: number; updated?: number; replaced?: number } | null>(null);

  // Reset strictly when modal opens or switches target tab (never on inline onClose/uploading changes!)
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

  // Separate Escape key listener
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !uploading) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, uploading, onClose]);

  if (!open) return null;

  const parseSheet = (wb: XLSX.WorkBook, sheetName: string): PreviewState => {
    const ws = wb.Sheets[sheetName];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: '',
      blankrows: true,
      raw: true,
    });
    const merges = (ws['!merges'] ?? []) as Array<{ s: { r: number; c: number }; e: { r: number; c: number } }>;

    if (mode === 'fabric') {
      const parsed = parseGreyFabricMatrix(matrix, merges);
      return {
        fileName: fileNameRef.current,
        sheetName,
        sheetNames: wb.SheetNames,
        headerRowIdx: parsed.headerRowIdx,
        detectedHeaders: parsed.detectedHeaders,
        customColumns: parsed.customColumns,
        skippedRows: parsed.skippedRows,
        orderCount: parsed.orderCount,
        fabricRows: parsed.rows,
      };
    }

    const parsed = parseGreyYarnMatrix(matrix, merges);
    return {
      fileName: fileNameRef.current,
      sheetName,
      sheetNames: wb.SheetNames,
      headerRowIdx: parsed.headerRowIdx,
      detectedHeaders: parsed.detectedHeaders,
      customColumns: [],
      skippedRows: parsed.skippedRows,
      orderCount: parsed.orderCount,
      yarnRows: parsed.rows,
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
      if (!wb.SheetNames.length) {
        setError('This workbook contains no readable worksheets.');
        return;
      }
      workbookRef.current = wb;
      fileNameRef.current = file.name;

      // Auto-pick the worksheet with the most valid parsed rows
      let best: PreviewState | null = null;
      for (const sName of wb.SheetNames) {
        const candidate = parseSheet(wb, sName);
        const rowCount =
          mode === 'fabric' ? (candidate.fabricRows?.length ?? 0) : (candidate.yarnRows?.length ?? 0);
        const bestCount =
          best ? (mode === 'fabric' ? (best.fabricRows?.length ?? 0) : (best.yarnRows?.length ?? 0)) : -1;
        if (rowCount > bestCount) best = candidate;
      }

      if (!best) {
        setError('Could not inspect any worksheet in this file.');
        return;
      }
      setPreview(best);

      const totalRows =
        mode === 'fabric' ? (best.fabricRows?.length ?? 0) : (best.yarnRows?.length ?? 0);
      if (totalRows === 0) {
        const headerHint = best.detectedHeaders.length
          ? `Detected headers: ${best.detectedHeaders.slice(0, 12).join(', ')}`
          : 'No headers were detected in the top rows.';
        setError(`No valid ${mode === 'fabric' ? 'Grey Fabric' : 'Grey Yarn'} rows found. ${headerHint}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to parse Excel file.');
    }
  };

  const handleSwitchSheet = (sheetName: string) => {
    if (!workbookRef.current) return;
    setError('');
    setResult(null);
    setConfirmReplace(false);
    const next = parseSheet(workbookRef.current, sheetName);
    setPreview(next);
    const totalRows =
      mode === 'fabric' ? (next.fabricRows?.length ?? 0) : (next.yarnRows?.length ?? 0);
    if (totalRows === 0) {
      const headerHint = next.detectedHeaders.length
        ? `Detected headers: ${next.detectedHeaders.slice(0, 12).join(', ')}`
        : 'No headers found.';
      setError(`No valid rows found in "${sheetName}". ${headerHint}`);
    }
  };

  const totalParsedRows =
    mode === 'fabric' ? (preview?.fabricRows?.length ?? 0) : (preview?.yarnRows?.length ?? 0);

  const handleSubmit = async () => {
    if (!preview || totalParsedRows === 0) return;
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
        mode === 'fabric' ? '/api/inventory/grey-fabric/import' : '/api/inventory/grey-yarn/import';
      const rowsToSend =
        mode === 'fabric'
          ? preview.fabricRows
          : preview.yarnRows?.map((r) => ({
              completion_date: r.completion_date,
              buyer_name: r.buyer_name,
              status: r.status,
              order_no: r.order_no,
              physical_yarn_count: r.physical_yarn_count,
              physical_yarn_lot: r.physical_yarn_lot,
              spinner: r.spinner,
              booking_qty: r.booking_qty,
              yarn_required: r._hasYarnReq ? r.yarn_required : null,
              total_received: r.total_received,
              total_issued: r.total_issued,
              excess_issued: r._hasExcess ? r.excess_issued : null,
              total_stock_qty: r._hasStock ? r.total_stock_qty : null,
              issued_balance: r._hasBalance ? r.issued_balance : null,
            }));

      const res = await apiFetch<{ inserted: number; updated?: number; replaced?: number }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ mode: importMode, rows: rowsToSend }),
      });
      setProgress(100);
      setResult(res);
      setConfirmReplace(false);
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Excel upload failed.');
      setProgress(0);
    } finally {
      window.clearInterval(timer);
      setUploading(false);
    }
  };

  const expectedHeaders =
    mode === 'fabric' ? GREY_FABRIC_IMPORT_HEADERS : GREY_YARN_TEMPLATE_HEADERS;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Upload Excel for ${mode === 'fabric' ? 'Grey Fabric Stock' : 'Grey Yarn Stock'}`}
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
                Upload Excel — {mode === 'fabric' ? 'Grey Fabric Stock' : 'Grey Yarn Stock'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Auto-detects header row (top {mode === 'fabric' ? '30' : '40'} rows), propagates merged cells, skips totals.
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
                    {preview.headerRowIdx >= 0 ? `Row ${preview.headerRowIdx + 1}` : 'Not found'}
                  </div>
                </div>
                <div className="rounded-md bg-slate-50 px-3 py-2 dark:bg-slate-800/70">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Valid Rows</div>
                  <div className="font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                    {totalParsedRows.toLocaleString('en-US')}
                  </div>
                </div>
                <div className="rounded-md bg-slate-50 px-3 py-2 dark:bg-slate-800/70">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Unique Orders</div>
                  <div className="font-bold text-blue-700 tabular-nums dark:text-blue-400">
                    {preview.orderCount.toLocaleString('en-US')}
                  </div>
                </div>
                <div className="rounded-md bg-slate-50 px-3 py-2 dark:bg-slate-800/70">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Skipped Totals/Blank</div>
                  <div className="font-bold text-slate-700 tabular-nums dark:text-slate-300">
                    {preview.skippedRows.toLocaleString('en-US')}
                  </div>
                </div>
              </div>

              {preview.customColumns.length > 0 && (
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Extra custom columns detected: <strong className="text-slate-800 dark:text-slate-200">{preview.customColumns.join(', ')}</strong>
                </p>
              )}
            </div>
          )}

          {/* Progress */}
          {uploading && (
            <div className="space-y-1.5 rounded-lg border border-blue-200 bg-blue-50/70 px-4 py-3 dark:border-blue-500/30 dark:bg-blue-500/10">
              <div className="flex items-center justify-between text-xs font-medium text-blue-800 dark:text-blue-300">
                <span className="flex items-center gap-2">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Uploading {totalParsedRows.toLocaleString('en-US')} rows to database...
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
                  Clicking <strong>Confirm & Replace</strong> will insert all{' '}
                  {totalParsedRows.toLocaleString('en-US')} new rows first and then remove older records once verified.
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
            <div className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <div className="text-xs">
                <div className="font-semibold">Import completed successfully</div>
                <p className="mt-0.5 tabular-nums">
                  Inserted <strong>{result.inserted.toLocaleString('en-US')}</strong> rows
                  {typeof result.updated === 'number' && result.updated > 0
                    ? `, updated ${result.updated.toLocaleString('en-US')} matching rows`
                    : ''}
                  {typeof result.replaced === 'number' && result.replaced > 0
                    ? ` (replaced ${result.replaced.toLocaleString('en-US')} previous rows)`
                    : ''}
                  .
                </p>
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
              disabled={uploading || totalParsedRows === 0}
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
