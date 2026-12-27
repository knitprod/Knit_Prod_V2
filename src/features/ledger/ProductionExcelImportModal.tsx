import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { normalizeCanonicalUnit } from '../../../shared/dashboardCalcEngine.ts';
import {
  LEDGER_DATA_COLUMNS,
  autoMapExcelHeaders,
  parseExcelDate,
  validateLedgerRecord,
  type LedgerColumnId,
  type ProductionLedgerRecord,
} from '../../../shared/productionLedgerSchema.ts';
import { apiFetch } from '../../lib/api.ts';

interface ProductionExcelImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported: (summary: {
    inserted: number;
    updated?: number;
    replaced?: number;
    skippedDuplicates: number;
  }) => void;
}

interface ImportReport {
  inserted: number;
  updated?: number;
  replaced?: number;
  skippedDuplicates: number;
  eslNormalizedCount: number;
  errors: Array<{ rowIndex: number; message: string }>;
}

const EXPECTED_HEADERS = [
  'Date', 'Floor', 'Bulk MC', 'Sample MC', 'Total MC', 'MC Efficiency',
  'Target Bulk Prod', 'Bulk Prod', 'Sample Prod', 'Hold', 'Reject', 'Jhute',
  'Needle Broken', 'Sinker Broken', 'Oil Consume', 'Belt Broken',
];

function detectLedgerHeaderRow(matrix: unknown[][]): number {
  const tokens = ['date', 'floor', 'unit', 'bulk', 'sample', 'production', 'reject', 'hold', 'jhute', 'needle', 'oil'];
  let bestRow = 0;
  let bestScore = -1;
  for (let r = 0; r < Math.min(20, matrix.length); r++) {
    const cells = matrix[r] ?? [];
    let score = 0;
    for (const c of cells) {
      const s = String(c ?? '').toLowerCase();
      if (s && tokens.some((t) => s.includes(t))) score++;
    }
    if (score > bestScore) {
      bestScore = score;
      bestRow = r;
    }
  }
  return bestScore > 0 ? bestRow : 0;
}

export function ProductionExcelImportModal({
  open,
  onClose,
  onImported,
}: ProductionExcelImportModalProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const workbookRef = useRef<XLSX.WorkBook | null>(null);

  const [importMode, setImportMode] = useState<'replace' | 'merge'>('replace');
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [fileName, setFileName] = useState('');
  const [sheetName, setSheetName] = useState('');
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [headerRowIdx, setHeaderRowIdx] = useState(0);
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, unknown>[]>([]);
  const [mapping, setMapping] = useState<Record<string, LedgerColumnId | ''>>({});
  const [showMapping, setShowMapping] = useState(false);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [report, setReport] = useState<ImportReport | null>(null);

  // Reset state strictly when modal opens
  useEffect(() => {
    if (!open) return;
    setImportMode('replace');
    setConfirmReplace(false);
    setFileName('');
    setSheetName('');
    setSheetNames([]);
    setHeaderRowIdx(0);
    setHeaders([]);
    setRawRows([]);
    setMapping({});
    setShowMapping(false);
    setError('');
    setProgress(0);
    setReport(null);
    workbookRef.current = null;
    if (inputRef.current) inputRef.current.value = '';
  }, [open]);

  // Separate Escape key listener
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !uploading) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, uploading, onClose]);

  const loadSheet = (wb: XLSX.WorkBook, targetSheet: string) => {
    const ws = wb.Sheets[targetSheet];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: '',
      blankrows: true,
      raw: true,
    });
    const hIdx = detectLedgerHeaderRow(matrix);
    const headerRow = (matrix[hIdx] ?? []).map((h) => String(h ?? '').trim());
    const detectedHeaders: string[] = [];
    const colIndices: Array<{ header: string; idx: number }> = [];
    headerRow.forEach((h, idx) => {
      if (h && !detectedHeaders.includes(h)) {
        detectedHeaders.push(h);
        colIndices.push({ header: h, idx });
      }
    });

    const rows: Record<string, unknown>[] = [];
    for (let r = hIdx + 1; r < matrix.length; r++) {
      const cells = matrix[r] ?? [];
      if (!cells.some((c) => String(c ?? '').trim() !== '')) continue;
      const obj: Record<string, unknown> = {};
      for (const { header, idx } of colIndices) {
        obj[header] = cells[idx] ?? '';
      }
      rows.push(obj);
    }

    setSheetName(targetSheet);
    setSheetNames(wb.SheetNames);
    setHeaderRowIdx(hIdx);
    setHeaders(detectedHeaders);
    setRawRows(rows);
    setMapping(autoMapExcelHeaders(detectedHeaders));
    if (rows.length === 0) {
      setError(`No data rows found in sheet "${targetSheet}".`);
    }
  };

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setReport(null);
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
      setFileName(file.name);
      loadSheet(wb, wb.SheetNames[0]);
    } catch {
      setError('Could not read the spreadsheet file. Please verify it is not corrupted.');
    }
  };

  const handleSwitchSheet = (nextSheet: string) => {
    if (!workbookRef.current) return;
    setError('');
    setReport(null);
    setConfirmReplace(false);
    loadSheet(workbookRef.current, nextSheet);
  };

  const analysis = useMemo(() => {
    const mappedRows: Array<Record<string, unknown>> = [];
    let eslAliasCount = 0;
    let duplicateInFile = 0;
    let invalidCount = 0;
    const seen = new Set<string>();
    const uniqueUnits = new Set<string>();
    const sampleErrors: string[] = [];

    for (let i = 0; i < rawRows.length; i++) {
      const src = rawRows[i];
      const obj: Record<string, unknown> = {};
      for (const h of headers) {
        const targetId = mapping[h];
        if (!targetId) continue;
        obj[targetId] = src[h];
      }
      const iso = parseExcelDate(obj.date);
      obj.date = iso;
      const rawFloor = String(obj.floor ?? obj.unit ?? '').trim();
      if (/esl[\s\-_]*ext[\s\-_]*1|esl[\s\-_]*extension[\s\-_]*1/i.test(rawFloor)) {
        eslAliasCount += 1;
      }
      const canon = normalizeCanonicalUnit(rawFloor);
      const errs = validateLedgerRecord(obj as Partial<ProductionLedgerRecord>);
      if (errs.length > 0) {
        invalidCount += 1;
        if (sampleErrors.length < 4) sampleErrors.push(`Row ${headerRowIdx + i + 2}: ${errs[0]}`);
        continue;
      }
      const key = `${iso}|${canon}`;
      if (seen.has(key)) {
        duplicateInFile += 1;
        continue;
      }
      seen.add(key);
      uniqueUnits.add(canon);
      mappedRows.push(obj);
    }

    return {
      mappedRows,
      eslAliasCount,
      duplicateInFile,
      invalidCount,
      uniqueUnitCount: uniqueUnits.size,
      sampleErrors,
    };
  }, [rawRows, headers, mapping, headerRowIdx]);

  if (!open) return null;

  const handleSubmit = async () => {
    if (analysis.mappedRows.length === 0) return;
    if (importMode === 'replace' && !confirmReplace) {
      setConfirmReplace(true);
      return;
    }

    setUploading(true);
    setError('');
    setReport(null);
    setProgress(22);

    const timer = window.setInterval(() => {
      setProgress((p) => (p < 88 ? p + 7 : p));
    }, 350);

    try {
      const res = await apiFetch<ImportReport>('/api/production-ledger/import', {
        method: 'POST',
        body: JSON.stringify({
          mode: importMode,
          rows: analysis.mappedRows,
        }),
      });
      const finalReport: ImportReport = {
        ...res,
        skippedDuplicates: (res.skippedDuplicates ?? 0) + analysis.duplicateInFile,
      };
      setProgress(100);
      setReport(finalReport);
      setConfirmReplace(false);
      onImported({
        inserted: finalReport.inserted,
        updated: finalReport.updated,
        replaced: finalReport.replaced,
        skippedDuplicates: finalReport.skippedDuplicates,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Excel import failed.');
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
      aria-label="Upload Excel for Production Ledger"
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
                Upload Excel — Production Ledger
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Auto-detects header row (top 20 rows), maps 52 columns, normalizes ESL-EXT-1 → ESL-EXT-2.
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
                Inserts and updates records safely first, then removes obsolete rows only after upload succeeds.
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
                Updates matching (Date, Floor) entries and inserts new rows without deleting other records.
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
              Expected columns: {EXPECTED_HEADERS.join(', ')}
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
          {headers.length > 0 && (
            <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/60">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-slate-900 dark:text-slate-100">{fileName}</div>
                <div className="flex items-center gap-2">
                  {sheetNames.length > 1 && (
                    <label className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>Worksheet:</span>
                      <select
                        value={sheetName}
                        disabled={uploading}
                        onChange={(e) => handleSwitchSheet(e.target.value)}
                        className="rounded border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      >
                        {sheetNames.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowMapping((v) => !v)}
                    className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    Column Mapping ({Object.values(mapping).filter(Boolean).length}/{headers.length})
                    {showMapping ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-md bg-slate-50 px-3 py-2 dark:bg-slate-800/70">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Header Row</div>
                  <div className="font-bold text-slate-900 tabular-nums dark:text-slate-100">
                    Row {headerRowIdx + 1}
                  </div>
                </div>
                <div className="rounded-md bg-slate-50 px-3 py-2 dark:bg-slate-800/70">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Valid Rows</div>
                  <div className="font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                    {analysis.mappedRows.length.toLocaleString('en-US')}
                  </div>
                </div>
                <div className="rounded-md bg-slate-50 px-3 py-2 dark:bg-slate-800/70">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Units / Aliased</div>
                  <div className="font-bold text-blue-700 tabular-nums dark:text-blue-400">
                    {analysis.uniqueUnitCount.toLocaleString('en-US')}
                    {analysis.eslAliasCount > 0 ? ` (${analysis.eslAliasCount} ESL-2)` : ''}
                  </div>
                </div>
                <div className="rounded-md bg-slate-50 px-3 py-2 dark:bg-slate-800/70">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Skipped / Invalid</div>
                  <div className="font-bold text-slate-700 tabular-nums dark:text-slate-300">
                    {(analysis.duplicateInFile + analysis.invalidCount).toLocaleString('en-US')}
                  </div>
                </div>
              </div>

              {analysis.sampleErrors.length > 0 && (
                <div className="rounded-md border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                  <span className="font-semibold">Sample skipped rows: </span>
                  {analysis.sampleErrors.join(' · ')}
                </div>
              )}

              {showMapping && (
                <div className="grid max-h-56 grid-cols-1 gap-2 overflow-y-auto rounded-md border border-slate-200 bg-slate-50/50 p-3 sm:grid-cols-2 lg:grid-cols-3 dark:border-slate-700 dark:bg-slate-800/40">
                  {headers.map((h) => (
                    <div
                      key={h}
                      className="flex flex-col gap-1 rounded border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-900"
                    >
                      <span className="truncate text-[11px] font-semibold text-slate-700 dark:text-slate-300" title={h}>
                        {h}
                      </span>
                      <select
                        value={mapping[h] ?? ''}
                        disabled={uploading}
                        onChange={(e) =>
                          setMapping((prev) => ({
                            ...prev,
                            [h]: e.target.value as LedgerColumnId | '',
                          }))
                        }
                        className="h-7 rounded border border-slate-300 bg-white px-1.5 text-[11px] text-slate-900 dark:border-slate-600 dark:bg-slate-950 dark:text-slate-100"
                      >
                        <option value="">— Ignore —</option>
                        {LEDGER_DATA_COLUMNS.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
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
                  Uploading {analysis.mappedRows.length.toLocaleString('en-US')} rows to database...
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
          {confirmReplace && !uploading && !report && (
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="text-xs">
                <div className="font-semibold">Confirm dataset replacement</div>
                <p className="mt-0.5 text-[11px] opacity-90">
                  Clicking <strong>Confirm & Replace</strong> will sync all{' '}
                  {analysis.mappedRows.length.toLocaleString('en-US')} validated rows first and then remove older entries once verified.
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
          {report && (
            <div className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <div className="text-xs">
                <div className="font-semibold">Import completed successfully</div>
                <p className="mt-0.5 tabular-nums">
                  Inserted <strong>{report.inserted.toLocaleString('en-US')}</strong> rows
                  {typeof report.updated === 'number' && report.updated > 0
                    ? `, updated ${report.updated.toLocaleString('en-US')} matching rows`
                    : ''}
                  {typeof report.replaced === 'number' && report.replaced > 0
                    ? ` (replaced ${report.replaced.toLocaleString('en-US')} previous rows)`
                    : ''}
                  {report.eslNormalizedCount > 0
                    ? ` · ${report.eslNormalizedCount} ESL-EXT-1 normalized`
                    : ''}
                  .
                </p>
                {report.errors.length > 0 && (
                  <p className="mt-1 text-[11px] text-amber-800 dark:text-amber-300">
                    {report.errors.length} row(s) skipped: {report.errors[0].message}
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
            {report ? 'Done' : 'Cancel'}
          </button>
          {!report && (
            <button
              type="button"
              disabled={uploading || analysis.mappedRows.length === 0}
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
