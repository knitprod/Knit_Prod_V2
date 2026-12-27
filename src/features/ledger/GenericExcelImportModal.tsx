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
import type { ErpModuleDef } from '../../../shared/constants.ts';
import type { ExcelImportJob } from '../../../shared/types.ts';
import { apiFetch } from '../../lib/api.ts';

interface GenericExcelImportModalProps {
  open: boolean;
  moduleDef: ErpModuleDef;
  isAdmin: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

interface PreviewState {
  fileName: string;
  file: File;
  sheetName: string;
  sheetNames: string[];
  headerRowIdx: number;
  validRows: number;
  matchedCols: number;
  skippedRows: number;
}

function normColKey(val: unknown): string {
  return String(val ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function GenericExcelImportModal({
  open,
  moduleDef,
  isAdmin,
  onClose,
  onSuccess,
}: GenericExcelImportModalProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const workbookRef = useRef<XLSX.WorkBook | null>(null);
  const selectedFileRef = useRef<File | null>(null);

  const tableName = moduleDef.table ?? '';
  const allowedCols = (moduleDef.columns ?? []).map((c) => c.key);
  const expectedLabels = (moduleDef.columns ?? []).map((c) => c.label);

  const [importMode, setImportMode] = useState<'replace' | 'merge'>(isAdmin ? 'replace' : 'merge');
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [activeJob, setActiveJob] = useState<ExcelImportJob | null>(null);

  // Reset state strictly when modal opens or switches table
  useEffect(() => {
    if (!open) return;
    setImportMode(isAdmin ? 'replace' : 'merge');
    setConfirmReplace(false);
    setPreview(null);
    setError('');
    setProgress(0);
    setActiveJob(null);
    workbookRef.current = null;
    selectedFileRef.current = null;
    if (inputRef.current) inputRef.current.value = '';
  }, [open, tableName, isAdmin]);

  // Separate Escape key listener
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !uploading) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, uploading, onClose]);

  // Poll server job progress while uploading
  useEffect(() => {
    if (!activeJob || activeJob.status === 'completed' || activeJob.status === 'failed') return;
    const timer = window.setInterval(async () => {
      try {
        const res = await apiFetch<{ job: ExcelImportJob }>(`/api/excel/jobs/${activeJob.jobId}`);
        setActiveJob(res.job);
        setProgress(Math.max(12, res.job.progressPct));
        if (res.job.status === 'completed') {
          setUploading(false);
          setProgress(100);
          onSuccess();
        } else if (res.job.status === 'failed') {
          setUploading(false);
          setProgress(0);
          setError(res.job.error || 'Excel upload failed.');
        }
      } catch (err) {
        setUploading(false);
        setProgress(0);
        setError(err instanceof Error ? err.message : 'Lost connection while tracking import progress.');
      }
    }, 650);
    return () => window.clearInterval(timer);
  }, [activeJob, onSuccess]);

  if (!open || !tableName) return null;

  const inspectSheet = (wb: XLSX.WorkBook, sheetName: string, file: File): PreviewState => {
    const ws = wb.Sheets[sheetName];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: '',
      blankrows: true,
    });
    const colSet = new Set(allowedCols.map((c) => normColKey(c)));
    let headerRowIdx = 0;
    let bestScore = -1;
    for (let r = 0; r < Math.min(15, matrix.length); r++) {
      const cells = matrix[r] ?? [];
      let score = 0;
      for (const c of cells) {
        const k = normColKey(c);
        if (k && colSet.has(k)) score++;
      }
      if (score > bestScore) {
        bestScore = score;
        headerRowIdx = r;
      }
    }

    const headerCells = (matrix[headerRowIdx] ?? []).map((h) => normColKey(h));
    const matchedCols = headerCells.filter((h) => h && colSet.has(h)).length;
    let validRows = 0;
    let skippedRows = 0;
    for (let r = headerRowIdx + 1; r < matrix.length; r++) {
      const cells = matrix[r] ?? [];
      const hasVal = headerCells.some((h, idx) => {
        if (!h || !colSet.has(h)) return false;
        const v = cells[idx];
        return v !== null && v !== undefined && String(v).trim() !== '';
      });
      if (hasVal) validRows++;
      else skippedRows++;
    }

    return {
      fileName: file.name,
      file,
      sheetName,
      sheetNames: wb.SheetNames,
      headerRowIdx,
      validRows,
      matchedCols,
      skippedRows,
    };
  };

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setActiveJob(null);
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
      selectedFileRef.current = file;
      const best = inspectSheet(wb, wb.SheetNames[0], file);
      setPreview(best);
      if (best.validRows === 0) {
        setError('No matching rows found in the first sheet. Check column headers.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to parse Excel file.');
    }
  };

  const handleSwitchSheet = (nextSheet: string) => {
    if (!workbookRef.current || !selectedFileRef.current) return;
    setError('');
    setActiveJob(null);
    setConfirmReplace(false);
    const next = inspectSheet(workbookRef.current, nextSheet, selectedFileRef.current);
    setPreview(next);
    if (next.validRows === 0) {
      setError(`No matching rows found in "${nextSheet}".`);
    }
  };

  const handleSubmit = async () => {
    if (!preview || preview.validRows === 0) return;
    if (importMode === 'replace' && !confirmReplace) {
      setConfirmReplace(true);
      return;
    }

    setUploading(true);
    setError('');
    setActiveJob(null);
    setProgress(12);
    setConfirmReplace(false);

    try {
      const fd = new FormData();
      fd.append('file', preview.file);
      fd.append('mode', importMode);
      fd.append('sheetName', preview.sheetName);

      const res = await apiFetch<{ job: ExcelImportJob }>(`/api/excel/import/${tableName}`, {
        method: 'POST',
        body: fd,
      });
      setActiveJob(res.job);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Excel upload failed.');
      setUploading(false);
      setProgress(0);
    }
  };

  const isCompleted = activeJob?.status === 'completed';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Upload Excel for ${moduleDef.label}`}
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
                Upload Excel — {moduleDef.label}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Auto-detects header row (top 15 rows), skips blank lines, supports live progress.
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
              disabled={uploading || !isAdmin}
              onClick={() => {
                setImportMode('replace');
                setConfirmReplace(false);
              }}
              className={`rounded-lg border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                importMode === 'replace'
                  ? 'border-blue-500 bg-blue-50/70 dark:border-blue-500/60 dark:bg-blue-500/10'
                  : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/50 dark:hover:bg-slate-800'
              }`}
            >
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Replace Dataset {!isAdmin ? '(Admin only)' : ''}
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
              Expected columns: {expectedLabels.join(', ')}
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
                    {preview.validRows.toLocaleString('en-US')}
                  </div>
                </div>
                <div className="rounded-md bg-slate-50 px-3 py-2 dark:bg-slate-800/70">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Columns Matched</div>
                  <div className="font-bold text-blue-700 tabular-nums dark:text-blue-400">
                    {preview.matchedCols.toLocaleString('en-US')}
                  </div>
                </div>
                <div className="rounded-md bg-slate-50 px-3 py-2 dark:bg-slate-800/70">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Skipped Blank</div>
                  <div className="font-bold text-slate-700 tabular-nums dark:text-slate-300">
                    {preview.skippedRows.toLocaleString('en-US')}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Progress */}
          {uploading && (
            <div className="space-y-1.5 rounded-lg border border-blue-200 bg-blue-50/70 px-4 py-3 dark:border-blue-500/30 dark:bg-blue-500/10">
              <div className="flex items-center justify-between text-xs font-medium text-blue-800 dark:text-blue-300">
                <span className="flex items-center gap-2">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Uploading {(activeJob?.totalRows || preview?.validRows || 0).toLocaleString('en-US')} rows to database...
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
          {confirmReplace && !uploading && !isCompleted && (
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="text-xs">
                <div className="font-semibold">Confirm dataset replacement</div>
                <p className="mt-0.5 text-[11px] opacity-90">
                  Clicking <strong>Confirm & Replace</strong> will insert all{' '}
                  {(preview?.validRows ?? 0).toLocaleString('en-US')} new rows first and then remove older records once verified.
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
          {isCompleted && activeJob && (
            <div className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <div className="text-xs">
                <div className="font-semibold">Import completed successfully</div>
                <p className="mt-0.5 tabular-nums">
                  Inserted <strong>{(activeJob.insertedRows ?? activeJob.processedRows).toLocaleString('en-US')}</strong> rows
                  {typeof activeJob.updatedRows === 'number' && activeJob.updatedRows > 0
                    ? `, updated ${activeJob.updatedRows.toLocaleString('en-US')} matching rows`
                    : ''}
                  {typeof activeJob.replacedRows === 'number' && activeJob.replacedRows > 0
                    ? ` (replaced ${activeJob.replacedRows.toLocaleString('en-US')} previous rows)`
                    : ''}
                  .
                </p>
                {activeJob.failedRows > 0 && (
                  <p className="mt-1 text-[11px] text-amber-800 dark:text-amber-300">
                    {activeJob.failedRows} row(s) failed{activeJob.error ? `: ${activeJob.error}` : '.'}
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
            {isCompleted ? 'Done' : 'Cancel'}
          </button>
          {!isCompleted && (
            <button
              type="button"
              disabled={uploading || !preview || preview.validRows === 0}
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
