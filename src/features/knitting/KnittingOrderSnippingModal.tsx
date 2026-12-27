import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  Loader2,
  X,
} from 'lucide-react';
import type { KnittingStatusOrder } from '../../../shared/knittingStatusEngine.ts';
import {
  ConditionBadge,
  OtdBadge,
  calcCompletionPct,
  formatKg,
} from './knittingUi.tsx';

interface KnittingOrderSnippingModalProps {
  order: KnittingStatusOrder | null;
  onClose: () => void;
}

export function KnittingOrderSnippingModal({
  order,
  onClose,
}: KnittingOrderSnippingModalProps) {
  const captureRef = useRef<HTMLDivElement>(null);
  const [includeSpecs, setIncludeSpecs] = useState(true);
  const [busy, setBusy] = useState<'download' | 'copy' | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!order) return;
    setFeedback(null);
  }, [order]);

  useEffect(() => {
    if (!order) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [order, onClose]);

  if (!order) return null;

  const pct = calcCompletionPct(order.production, order.greyQty);
  const isPmc = order.source === 'pmc';
  const generatedLabel = new Date().toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const renderCanvas = async () => {
    if (!captureRef.current) throw new Error('Preview card is not ready.');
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
      const safeOrder = order.orderNo.replace(/[^a-zA-Z0-9_-]/g, '_');
      link.download = `epyllion-knitting-${safeOrder}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
      setFeedback({ kind: 'success', text: 'PNG report downloaded.' });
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
        throw new Error('Clipboard image copy is not supported in this browser. Use Download PNG instead.');
      }
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setFeedback({ kind: 'success', text: 'Executive card copied to clipboard.' });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Clipboard copy failed. Try Download PNG.',
      });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Snipping Tool for Order ${order.orderNo}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
              <Camera className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Executive Order Snip — {order.orderNo}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                High-resolution PNG snapshot ready for management reports & messaging.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIncludeSpecs((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {includeSpecs ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              {includeSpecs ? 'Hide Fabric Specs' : 'Show Fabric Specs'}
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {busy === 'copy' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              Copy Image
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f2942] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#173b5e] disabled:opacity-50"
            >
              {busy === 'download' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              Download PNG
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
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

        {/* Scrollable Preview Surface */}
        <div className="flex-1 overflow-auto bg-slate-100 p-5 dark:bg-slate-950">
          <div
            ref={captureRef}
            className="mx-auto w-full max-w-[920px] rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm"
          >
            {/* Card Banner */}
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Epyllion Knitex Ltd. · {isPmc ? 'Textile Close By PMC' : 'Knitting Status — Running Orders'}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-2.5">
                  <h3 className="text-2xl font-bold tracking-tight text-[#0f2942]">
                    {order.orderNo}
                  </h3>
                  <ConditionBadge condition={order.condition} />
                  {!isPmc && <OtdBadge state={order.otdStatus} label="OTD" />}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                  <span>
                    <strong className="font-semibold text-slate-800">Buyer:</strong> {order.buyerName}
                  </span>
                  <span>
                    <strong className="font-semibold text-slate-800">Team Leader:</strong> {order.teamLeader}
                  </span>
                  <span>
                    <strong className="font-semibold text-slate-800">Fabric Items:</strong> {order.itemCount}
                  </span>
                </div>
              </div>
              <div className="text-right text-[11px] text-slate-500">
                <div className="font-semibold text-slate-700">Snapshot Generated</div>
                <div className="tabular-nums">{generatedLabel}</div>
                {isPmc && order.closedDate && (
                  <div className="mt-1">
                    Closed: <span className="font-semibold text-slate-700">{order.closedDate}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Schedule Strip (Running Orders) */}
            {!isPmc && (
              <div className="mt-4 grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      Knit Start (PMC / Actual)
                    </div>
                    <div className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                      {order.pmcKnitStartDate || '—'}{' '}
                      <span className="text-slate-400">/</span>{' '}
                      {order.actualKnitStartDate || '—'}
                    </div>
                  </div>
                  <OtdBadge state={order.startOtd} label="Start" />
                </div>
                <div className="flex items-center justify-between gap-2 border-l border-slate-200 pl-3">
                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      Knit End (PMC / Actual)
                    </div>
                    <div className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                      {order.pmcKnitEndDate || '—'}{' '}
                      <span className="text-slate-400">/</span>{' '}
                      {order.actualKnitEndDate || '—'}
                    </div>
                  </div>
                  <OtdBadge state={order.endOtd} label="End" />
                </div>
              </div>
            )}

            {/* 4 Qty Boxes + Progress */}
            <div className="mt-4 grid grid-cols-4 gap-3">
              <div className="rounded-lg border border-slate-200 bg-white p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Required Qty
                </div>
                <div className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
                  {formatKg(order.reqQty)} <span className="text-xs font-medium text-slate-500">Kg</span>
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Grey Qty
                </div>
                <div className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
                  {formatKg(order.greyQty)} <span className="text-xs font-medium text-slate-500">Kg</span>
                </div>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
                  Production
                </div>
                <div className="mt-1 text-lg font-bold text-emerald-700 tabular-nums">
                  {formatKg(order.production)} <span className="text-xs font-medium text-emerald-600">Kg</span>
                </div>
              </div>
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-amber-700">
                  Knit Balance
                </div>
                <div className="mt-1 text-lg font-bold text-amber-700 tabular-nums">
                  {formatKg(order.knitBalance)} <span className="text-xs font-medium text-amber-600">Kg</span>
                </div>
              </div>
            </div>

            <div className="mt-3">
              <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-slate-600">
                <span>Production Progress (vs Grey Qty)</span>
                <span className="tabular-nums text-[#0f2942]">{pct}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className={`h-full rounded-full ${
                    pct >= 100 ? 'bg-emerald-500' : pct > 0 ? 'bg-blue-600' : 'bg-amber-500'
                  }`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>

            {/* Fabric Specs Table */}
            {includeSpecs && order.items.length > 0 && (
              <div className="mt-4 overflow-hidden rounded-lg border border-slate-200">
                <table className="w-full border-collapse text-left text-[11px]">
                  <thead className="bg-[#0f2942] text-white">
                    <tr>
                      <th className="px-2.5 py-2 font-semibold">Color</th>
                      {!isPmc && <th className="px-2 py-2 font-semibold">M/C</th>}
                      <th className="px-2 py-2 font-semibold">Fab. Type</th>
                      <th className="px-2 py-2 font-semibold">FGSM</th>
                      <th className="px-2 py-2 font-semibold">F.Width</th>
                      {!isPmc && <th className="px-2 py-2 font-semibold">Gauge & Dia</th>}
                      <th className="px-2 py-2 text-right font-semibold">Req</th>
                      <th className="px-2 py-2 text-right font-semibold">Grey</th>
                      <th className="px-2 py-2 text-right font-semibold">Prod</th>
                      <th className="px-2 py-2 text-right font-semibold">Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {order.items.slice(0, 40).map((it, idx) => (
                      <tr
                        key={it.id}
                        className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}
                      >
                        <td className="border-t border-slate-200 px-2.5 py-1.5 font-semibold text-slate-900">
                          {it.color}
                        </td>
                        {!isPmc && (
                          <td className="border-t border-slate-200 px-2 py-1.5 text-slate-600">
                            {it.mcType}
                          </td>
                        )}
                        <td className="border-t border-slate-200 px-2 py-1.5 text-slate-700">
                          {it.fabType}
                        </td>
                        <td className="border-t border-slate-200 px-2 py-1.5 text-slate-700 tabular-nums">
                          {it.fgsm}
                        </td>
                        <td className="border-t border-slate-200 px-2 py-1.5 text-slate-700 tabular-nums">
                          {it.fWidth}
                        </td>
                        {!isPmc && (
                          <td className="border-t border-slate-200 px-2 py-1.5 text-slate-600">
                            {it.gaugeDia}
                          </td>
                        )}
                        <td className="border-t border-slate-200 px-2 py-1.5 text-right tabular-nums text-slate-700">
                          {formatKg(it.reqQty)}
                        </td>
                        <td className="border-t border-slate-200 px-2 py-1.5 text-right tabular-nums text-slate-700">
                          {formatKg(it.greyQty)}
                        </td>
                        <td className="border-t border-slate-200 px-2 py-1.5 text-right font-semibold tabular-nums text-emerald-700">
                          {formatKg(it.production)}
                        </td>
                        <td className="border-t border-slate-200 px-2 py-1.5 text-right font-semibold tabular-nums text-amber-700">
                          {formatKg(it.knitBalance)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {order.items.length > 40 && (
                  <div className="border-t border-slate-200 bg-slate-50 px-3 py-1.5 text-[10px] text-slate-500">
                    Showing first 40 of {order.items.length} fabric specification rows.
                  </div>
                )}
              </div>
            )}

            {order.remarks && (
              <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                <strong className="text-slate-800">Remarks:</strong> {order.remarks}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
