import { useEffect, useRef, useState } from 'react';
import { Camera, Check, Copy, Download, Eye, EyeOff, Loader2, X } from 'lucide-react';
import type { RaihanAllocatedYarnRow } from '../../../shared/raihanSmartEngine.ts';

export interface YarnAllocationSnapData {
  orderNo: string;
  buyerName: string;
  teamLeader: string;
  status: string;
  filterColor?: string | null;
  totalRequired: number;
  totalAllocated: number;
  balance: number;
  items: RaihanAllocatedYarnRow[];
}

function formatWhole(val: number): string {
  const n = Number(val);
  if (!Number.isFinite(n)) return '0';
  return Math.round(n).toLocaleString('en-US');
}

export function YarnAllocationSnippingModal({
  data,
  onClose,
}: {
  data: YarnAllocationSnapData | null;
  onClose: () => void;
}) {
  const captureRef = useRef<HTMLDivElement>(null);
  const [includeItems, setIncludeItems] = useState(true);
  const [busy, setBusy] = useState<'download' | 'copy' | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!data) return;
    setFeedback(null);
    setIncludeItems(true);
  }, [data]);

  useEffect(() => {
    if (!data) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [data, onClose]);

  if (!data) return null;

  const allocPct =
    data.totalRequired > 0
      ? Math.round((data.totalAllocated / data.totalRequired) * 1000) / 10
      : data.totalAllocated > 0
      ? 100
      : 0;

  const generatedLabel = new Date().toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const renderCanvas = async () => {
    if (!captureRef.current) throw new Error('Snapshot card is not ready.');
    const mod = await import('html2canvas');
    const html2canvas = mod.default;
    return html2canvas(captureRef.current, {
      scale: 2,
      backgroundColor: '#ffffff',
      useCORS: true,
      logging: false,
    });
  };

  const handleDownload = async () => {
    setBusy('download');
    setFeedback(null);
    try {
      const canvas = await renderCanvas();
      const link = document.createElement('a');
      const safeOrder = data.orderNo.replace(/[^a-zA-Z0-9_-]/g, '_');
      link.download = `epyllion-yarn-allocation-${safeOrder}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
      setFeedback({ kind: 'success', text: 'PNG snapshot downloaded.' });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to generate PNG image.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleCopy = async () => {
    setBusy('copy');
    setFeedback(null);
    try {
      const canvas = await renderCanvas();
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((b) => {
          if (b) resolve(b);
          else reject(new Error('Failed to create image blob.'));
        }, 'image/png');
      });
      if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
        throw new Error('Clipboard image copy is not supported. Use Download PNG instead.');
      }
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setFeedback({ kind: 'success', text: 'Snapshot copied to clipboard.' });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Clipboard copy failed.',
      });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Yarn Allocation Snapshot for ${data.orderNo}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Camera className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Yarn Allocation Snapshot — {data.orderNo}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                High-resolution PNG card ready to copy or download.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIncludeItems((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {includeItems ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              {includeItems ? 'Hide Yarn Lines' : 'Show Yarn Lines'}
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {busy === 'copy' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Copy className="h-3.5 w-3.5" />}
              Copy Image
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f2942] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#173b5e] disabled:opacity-50"
            >
              {busy === 'download' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
              Download PNG
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={`flex items-center gap-2 border-b px-5 py-2 text-xs font-medium ${
              feedback.kind === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
                : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300'
            }`}
          >
            {feedback.kind === 'success' && <Check className="h-3.5 w-3.5" />}
            <span>{feedback.text}</span>
          </div>
        )}

        <div className="flex-1 overflow-auto bg-slate-100 p-5 dark:bg-slate-950">
          <div
            ref={captureRef}
            className="mx-auto w-full max-w-[960px] rounded-xl border border-slate-200 bg-white p-6 text-slate-900"
          >
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <p className="text-[11px] font-medium text-slate-500">
                  Epyllion Knitex Ltd. · Yarn Allocation Summary
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-2.5">
                  <h3 className="font-mono text-2xl font-bold tracking-tight text-[#0f2942]">
                    {data.orderNo}
                  </h3>
                  {data.status && (
                    <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-slate-700">
                      {data.status}
                    </span>
                  )}
                  {data.filterColor && (
                    <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800">
                      Color: {data.filterColor}
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-xs text-slate-600">
                  Buyer: <strong className="text-slate-900">{data.buyerName || '—'}</strong> · TL:{' '}
                  <strong className="text-slate-900">{data.teamLeader || '—'}</strong> · Groups:{' '}
                  <strong className="text-slate-900">{data.items.length}</strong>
                </p>
              </div>
              <div className="text-right text-[11px] text-slate-500">
                <div className="font-semibold text-slate-700">Snapshot Generated</div>
                <div className="tabular-nums">{generatedLabel}</div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-4 gap-3">
              <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 p-3">
                <div className="text-[11px] font-medium text-indigo-700">Yarn Required</div>
                <div className="mt-1 text-lg font-bold text-indigo-800 tabular-nums">
                  {formatWhole(data.totalRequired)} <span className="text-xs font-medium">Kg</span>
                </div>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3">
                <div className="text-[11px] font-medium text-emerald-700">Allocated Qty</div>
                <div className="mt-1 text-lg font-bold text-emerald-800 tabular-nums">
                  {formatWhole(data.totalAllocated)} <span className="text-xs font-medium">Kg</span>
                </div>
              </div>
              <div
                className={`rounded-lg border p-3 ${
                  data.balance < 0
                    ? 'border-rose-200 bg-rose-50/70'
                    : 'border-amber-200 bg-amber-50/70'
                }`}
              >
                <div
                  className={`text-[11px] font-medium ${
                    data.balance < 0 ? 'text-rose-700' : 'text-amber-800'
                  }`}
                >
                  Balance (Req − Alloc)
                </div>
                <div
                  className={`mt-1 text-lg font-bold tabular-nums ${
                    data.balance < 0 ? 'text-rose-800' : 'text-amber-900'
                  }`}
                >
                  {formatWhole(data.balance)} <span className="text-xs font-medium">Kg</span>
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="text-[11px] font-medium text-slate-600">Allocation %</div>
                <div className="mt-1 text-lg font-bold text-[#0f2942] tabular-nums">
                  {allocPct.toFixed(1)}%
                </div>
              </div>
            </div>

            {includeItems && data.items.length > 0 && (
              <div className="mt-4 overflow-hidden rounded-lg border border-slate-200">
                <table className="w-full border-collapse text-left text-[10.5px]">
                  <thead className="bg-[#0f2942] text-white">
                    <tr>
                      <th className="px-2.5 py-2 font-semibold">Color</th>
                      <th className="px-2 py-2 font-semibold">Fabric Type</th>
                      <th className="px-2 py-2 font-semibold">Allocated Yarn</th>
                      <th className="px-2 py-2 font-semibold">Lot</th>
                      <th className="px-2 py-2 font-semibold">Spinner</th>
                      <th className="px-2.5 py-2 text-right font-semibold">Allocated Qty (kg)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.slice(0, 60).map((it, idx) => (
                      <tr
                        key={`${it.color}-${it.fabType}-${it.allocatedYarn}-${it.lot}-${idx}`}
                        className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}
                      >
                        <td className="border-t border-slate-200 px-2.5 py-1.5 font-medium text-slate-900">
                          {it.color || '—'}
                        </td>
                        <td className="border-t border-slate-200 px-2 py-1.5 text-slate-700">
                          {it.fabType || '—'}
                        </td>
                        <td className="border-t border-slate-200 px-2 py-1.5 text-slate-800">
                          {it.allocatedYarn || '—'}
                        </td>
                        <td className="border-t border-slate-200 px-2 py-1.5 font-mono text-slate-700">
                          {it.lot || '—'}
                        </td>
                        <td className="border-t border-slate-200 px-2 py-1.5 text-slate-700">
                          {it.spinner || '—'}
                        </td>
                        <td className="border-t border-slate-200 px-2.5 py-1.5 text-right font-semibold text-emerald-700 tabular-nums">
                          {formatWhole(it.allocatedQty)}
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-slate-100 font-semibold text-slate-900">
                      <td className="border-t border-slate-300 px-2.5 py-2" colSpan={5}>
                        Total ({data.items.length} group{data.items.length === 1 ? '' : 's'})
                      </td>
                      <td className="border-t border-slate-300 px-2.5 py-2 text-right tabular-nums">
                        {formatWhole(data.items.reduce((s, r) => s + r.allocatedQty, 0))}
                      </td>
                    </tr>
                  </tbody>
                </table>
                {data.items.length > 60 && (
                  <div className="border-t border-slate-200 bg-slate-50 px-3 py-1.5 text-[10px] text-slate-500">
                    Showing first 60 of {data.items.length} yarn allocation groups.
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
