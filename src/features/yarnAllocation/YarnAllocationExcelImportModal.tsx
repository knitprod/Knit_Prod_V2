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
  YARN_ALLOC_EXPORT_HEADERS,
  parseYarnAllocationMatrix,
  type ParsedYarnAllocImportRow,
} from '../../../shared/yarnAllocationEngine.ts';
import { apiFetch } from '../../lib/api.ts';

interface PreviewState {
  fileName: string;
  sheetName: string;
  sheetNames: string[];
  headerRowIdx: number;
  detectedHeaders: string[];
  rawRowCount: number;
  mergedDuplicateCount: number;
  skippedRows: number;
  orderCount: number;
  rows: ParsedYarnAllocImportRow[];
}

export function YarnAllocationExcelImportModal({
  open,
  onClose,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const workbookRef = useRef<XLSX.WorkBook | null>(null);
  const fileNameRef = useRef('');

  const [importMode, setImportMode] = useState<'replace' | 'merge'>('replace');
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<{
    inserted: number;
    updated?: number;
    replaced?: number;
  } | null>(null);

  // Reset strictly when modal opens (never on inline onClose/uploading changes)
  useEffect(() => {
    if (!open) return;
    setPreview(null);
    setResult(null);
    setError('');
    setProgress(0);
    setConfirmReplace(false);
    setImportMode('replace');
    setDragOver(false);
    workbookRef.current = null;
    fileNameRef.current = '';
    if (inputRef.current) inputRef.current.value = '';
  }, [open]);

  // Separate Escape listener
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
    const parsed = parseYarnAllocationMatrix(matrix);
    return {
      fileName: fileNameRef.current,
      sheetName,
      sheetNames: wb.SheetNames,
      headerRowIdx: parsed.headerRowIdx,
      detectedHeaders: parsed.detectedHeaders,
      rawRowCount: parsed.rawRowCount,
      mergedDuplicateCount: parsed.mergedDuplicateCount,
      skippedRows: parsed.skippedRows,
      orderCount: parsed.orderCount,
      rows: parsed.rows,
    };
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setResult(null);
    setConfirmReplace(false);
    setProgress(0);

    if (!/\.(xlsx|xls|csv)$/i.test(file.name)) {
      setError('Only .xlsx, .xls, or .csv spreadsheet files are supported.');
      return;
    }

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
        if (!best || candidate.rows.length > best.rows.length) best = candidate;
      }

      if (!best) {
        setError('Could not inspect any worksheet in this file.');
        return;
      }
      setPreview(best);

      if (best.rows.length === 0) {
        const shown = best.detectedHeaders.slice(0, 24).join(', ');
        const extra = best.detectedHeaders.length > 24 ? ` (+${best.detectedHeaders.length - 24} more)` : '';
        const hint = best.detectedHeaders.length
          ? `Detected headers (${best.detectedHeaders.length}): ${shown}${extra}`
          : 'No headers were detected in the top 25 rows.';
        setError(`No valid Yarn Allocation rows found. Ensure an "Order Number" or "Fabric Booking No" column is present. ${hint}`);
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
    if (next.rows.length === 0) {
      const shown = next.detectedHeaders.slice(0, 24).join(', ');
      const extra = next.detectedHeaders.length > 24 ? ` (+${next.detectedHeaders.length - 24} more)` : '';
      const hint = next.detectedHeaders.length
        ? `Detected headers (${next.detectedHeaders.length}): ${shown}${extra}`
        : 'No headers found.';
      setError(`No valid rows found in "${sheetName}". Ensure an "Order Number" or "Fabric Booking No" column is present. ${hint}`);
    }
  };

  const handleSubmit = async () => {
    if (!preview || preview.rows.length === 0) return;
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
      const res = await apiFetch<{ inserted: number; updated?: number; replaced?: number }>(
        '/api/yarn-allocations/import',
        {
          method: 'POST',
          body: JSON.stringify({
            mode: importMode,
            rows: preview.rows,
          }),
        }
      );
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Upload Excel for Yarn Allocation"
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
                Upload Excel — Yarn Allocation
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Auto-detects header row (top 25 rows), carries blank Order No., groups &amp; sums duplicate lines.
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
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Replace Entire Dataset
              </div>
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
                Updates matching existing allocations and inserts new rows without deleting other data.
              </div>
            </button>
          </div>

          {/* Drag-and-Drop File Picker */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (!uploading) setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              if (uploading) return;
              const f = e.dataTransfer.files?.[0];
              if (f) void handleFile(f);
            }}
            className={`rounded-lg border border-dashed p-5 text-center transition-colors ${
              dragOver
                ? 'border-blue-500 bg-blue-50/60 dark:border-blue-400 dark:bg-blue-500/10'
                : 'border-slate-300 bg-slate-50/70 dark:border-slate-700 dark:bg-slate-800/30'
            }`}
          >
            <Upload className="mx-auto h-6 w-6 text-slate-400" />
            <p className="mt-2 font-medium text-slate-700 dark:text-slate-200">
              Drag &amp; drop or select an Excel workbook (.xlsx, .xls, or .csv)
            </p>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Expected columns: {YARN_ALLOC_EXPORT_HEADERS.slice(0, 12).join(', ')}, ...
            </p>
            <div className="mt-3">
              <input
                ref={inputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                disabled={uploading}
                onChange={(e) => void handleFile(e.target.files?.[0])}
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
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Grouped Lines</div>
                  <div className="font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                    {preview.rows.length.toLocaleString('en-US')}
                  </div>
                </div>
                <div className="rounded-md bg-slate-50 px-3 py-2 dark:bg-slate-800/70">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Unique Orders</div>
                  <div className="font-bold text-blue-700 tabular-nums dark:text-blue-400">
                    {preview.orderCount.toLocaleString('en-US')}
                  </div>
                </div>
                <div className="rounded-md bg-slate-50 px-3 py-2 dark:bg-slate-800/70">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Merged / Skipped</div>
                  <div className="font-bold text-slate-700 tabular-nums dark:text-slate-300">
                    {preview.mergedDuplicateCount.toLocaleString('en-US')} /{' '}
                    {preview.skippedRows.toLocaleString('en-US')}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Upload Progress */}
          {uploading && (
            <div className="space-y-1.5 rounded-lg border border-blue-200 bg-blue-50/70 px-4 py-3 dark:border-blue-500/30 dark:bg-blue-500/10">
              <div className="flex items-center justify-between text-xs font-medium text-blue-800 dark:text-blue-300">
                <span className="flex items-center gap-2">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Uploading {(preview?.rows.length ?? 0).toLocaleString('en-US')} grouped lines to database...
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
                  Clicking <strong>Confirm &amp; Replace</strong> will insert all{' '}
                  {(preview?.rows.length ?? 0).toLocaleString('en-US')} grouped rows first and then remove previous records once verified.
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
              disabled={uploading || !preview || preview.rows.length === 0}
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
