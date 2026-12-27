import { useEffect } from 'react';
import { Camera, Calendar, Layers, X } from 'lucide-react';
import {
  convertPmcGroupToSnipOrder,
  type KnittingStatusOrder,
  type PmcOrderGroup,
} from '../../../shared/knittingStatusEngine.ts';
import {
  ConditionBadge,
  OtdBadge,
  PmcStatusBadge,
  calcCompletionPct,
  formatKg,
} from './knittingUi.tsx';

interface KnittingOrderDetailsModalProps {
  runningOrder?: KnittingStatusOrder | null;
  pmcGroup?: PmcOrderGroup | null;
  onClose: () => void;
  onSnip: (order: KnittingStatusOrder) => void;
}

export function KnittingOrderDetailsModal({
  runningOrder,
  pmcGroup,
  onClose,
  onSnip,
}: KnittingOrderDetailsModalProps) {
  const isOpen = Boolean(runningOrder || pmcGroup);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  if (runningOrder) {
    const pct = calcCompletionPct(runningOrder.production, runningOrder.greyQty);
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
        role="dialog"
        aria-modal="true"
        aria-label={`Order Details ${runningOrder.orderNo}`}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="flex max-h-[92vh] w-full max-w-[1220px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
          {/* Header */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  {runningOrder.orderNo}
                </h2>
                <ConditionBadge condition={runningOrder.condition} />
                <OtdBadge state={runningOrder.otdStatus} label="OTD" />
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                <span>
                  Buyer: <strong className="font-semibold text-slate-800 dark:text-slate-200">{runningOrder.buyerName}</strong>
                </span>
                <span>
                  Team Leader: <strong className="font-semibold text-slate-800 dark:text-slate-200">{runningOrder.teamLeader}</strong>
                </span>
                <span className="inline-flex items-center gap-1">
                  <Layers className="h-3.5 w-3.5" />
                  {runningOrder.itemCount} Fabric Spec{runningOrder.itemCount === 1 ? '' : 's'}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onSnip(runningOrder)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f2942] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#173b5e]"
              >
                <Camera className="h-3.5 w-3.5" />
                Snip Order
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close details modal"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-auto p-6 space-y-5">
            {/* 4 Summary Metrics + Progress */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Required Qty
                </div>
                <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
                  {formatKg(runningOrder.reqQty)} <span className="text-xs font-medium text-slate-500">Kg</span>
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Grey Qty
                </div>
                <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
                  {formatKg(runningOrder.greyQty)} <span className="text-xs font-medium text-slate-500">Kg</span>
                </div>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 dark:border-emerald-500/30 dark:bg-emerald-500/10">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                  Production Qty
                </div>
                <div className="mt-1 text-xl font-bold text-emerald-700 tabular-nums dark:text-emerald-300">
                  {formatKg(runningOrder.production)} <span className="text-xs font-medium">Kg</span>
                </div>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 dark:border-amber-500/30 dark:bg-amber-500/10">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                  Knit Balance
                </div>
                <div className="mt-1 text-xl font-bold text-amber-700 tabular-nums dark:text-amber-300">
                  {formatKg(runningOrder.knitBalance)} <span className="text-xs font-medium">Kg</span>
                </div>
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-800/30">
                <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <span>Completion (vs Grey Qty)</span>
                  <span className="tabular-nums text-slate-900 dark:text-slate-100">{pct}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                  <div
                    className={`h-full rounded-full ${
                      pct >= 100 ? 'bg-emerald-500' : pct > 0 ? 'bg-blue-600' : 'bg-amber-500'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-800/30">
                <div>
                  <div className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    <Calendar className="h-3 w-3" /> Knit Start (PMC / Actual)
                  </div>
                  <div className="mt-0.5 text-xs font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                    {runningOrder.pmcKnitStartDate || '—'} / {runningOrder.actualKnitStartDate || '—'}
                  </div>
                </div>
                <OtdBadge state={runningOrder.startOtd} label="Start" />
              </div>
              <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-800/30">
                <div>
                  <div className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    <Calendar className="h-3 w-3" /> Knit End (PMC / Actual)
                  </div>
                  <div className="mt-0.5 text-xs font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                    {runningOrder.pmcKnitEndDate || '—'} / {runningOrder.actualKnitEndDate || '—'}
                  </div>
                </div>
                <OtdBadge state={runningOrder.endOtd} label="End" />
              </div>
            </div>

            {/* Full 17-col + Production Unit Breakdown Table */}
            <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1380px] border-collapse text-left text-xs">
                  <thead className="bg-slate-100 text-[11px] uppercase tracking-wider text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    <tr>
                      <th className="sticky left-0 z-10 border-b border-slate-200 bg-slate-100 px-3 py-2.5 font-semibold dark:border-slate-700 dark:bg-slate-800">
                        Color
                      </th>
                      <th className="border-b border-slate-200 px-2.5 py-2.5 font-semibold dark:border-slate-700">M/C Type</th>
                      <th className="border-b border-slate-200 px-2.5 py-2.5 font-semibold dark:border-slate-700">Fab. Type</th>
                      <th className="border-b border-slate-200 px-2.5 py-2.5 font-semibold dark:border-slate-700">FGSM</th>
                      <th className="border-b border-slate-200 px-2.5 py-2.5 font-semibold dark:border-slate-700">F. Width</th>
                      <th className="border-b border-slate-200 px-2.5 py-2.5 font-semibold dark:border-slate-700">Yarn Count</th>
                      <th className="border-b border-slate-200 px-2.5 py-2.5 font-semibold dark:border-slate-700">Gauge & Dia</th>
                      <th className="border-b border-slate-200 px-2.5 py-2.5 font-semibold dark:border-slate-700">Production Unit</th>
                      <th className="border-b border-slate-200 px-2.5 py-2.5 font-semibold dark:border-slate-700">Knit Start (PMC/ACT)</th>
                      <th className="border-b border-slate-200 px-2.5 py-2.5 font-semibold dark:border-slate-700">Knit End (PMC/ACT)</th>
                      <th className="border-b border-slate-200 px-2.5 py-2.5 text-right font-semibold dark:border-slate-700">Req. Qty</th>
                      <th className="border-b border-slate-200 px-2.5 py-2.5 text-right font-semibold dark:border-slate-700">Grey Qty</th>
                      <th className="border-b border-slate-200 px-2.5 py-2.5 text-right font-semibold dark:border-slate-700">Production</th>
                      <th className="border-b border-slate-200 px-2.5 py-2.5 text-right font-semibold dark:border-slate-700">Hold</th>
                      <th className="border-b border-slate-200 px-2.5 py-2.5 text-right font-semibold dark:border-slate-700">Reject</th>
                      <th className="border-b border-slate-200 px-2.5 py-2.5 text-right font-semibold dark:border-slate-700">ITM QTY</th>
                      <th className="border-b border-slate-200 px-2.5 py-2.5 text-right font-semibold dark:border-slate-700">Knit Balance</th>
                      <th className="border-b border-slate-200 px-2.5 py-2.5 text-right font-semibold dark:border-slate-700">Avg/Day</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {runningOrder.items.length === 0 ? (
                      <tr>
                        <td colSpan={18} className="px-4 py-8 text-center text-slate-500">
                          No fabric detail lines recorded for this order.
                        </td>
                      </tr>
                    ) : (
                      runningOrder.items.map((it, idx) => (
                        <tr
                          key={it.id}
                          className={
                            idx % 2 === 0
                              ? 'bg-white dark:bg-slate-900'
                              : 'bg-slate-50/70 dark:bg-slate-800/30'
                          }
                        >
                          <td className="sticky left-0 z-10 bg-inherit px-3 py-2 font-semibold text-slate-900 dark:text-slate-100">
                            {it.color}
                          </td>
                          <td className="px-2.5 py-2 text-slate-600 dark:text-slate-300">{it.mcType}</td>
                          <td className="px-2.5 py-2 text-slate-700 dark:text-slate-200">{it.fabType}</td>
                          <td className="px-2.5 py-2 tabular-nums text-slate-700 dark:text-slate-300">{it.fgsm}</td>
                          <td className="px-2.5 py-2 tabular-nums text-slate-700 dark:text-slate-300">{it.fWidth}</td>
                          <td className="px-2.5 py-2 text-slate-600 dark:text-slate-300">{it.yarnCount}</td>
                          <td className="px-2.5 py-2 text-slate-600 dark:text-slate-300">{it.gaugeDia}</td>
                          <td className="px-2.5 py-2 font-medium text-blue-700 dark:text-blue-300">
                            {it.productionUnit || '—'}
                          </td>
                          <td className="px-2.5 py-2 whitespace-nowrap tabular-nums text-[11px] text-slate-600 dark:text-slate-300">
                            <div>{it.pmcKnitStartDate || '—'}</div>
                            <div className="text-slate-400">{it.actualKnitStartDate || '—'}</div>
                          </td>
                          <td className="px-2.5 py-2 whitespace-nowrap tabular-nums text-[11px] text-slate-600 dark:text-slate-300">
                            <div>{it.pmcKnitEndDate || '—'}</div>
                            <div className="text-slate-400">{it.actualKnitEndDate || '—'}</div>
                          </td>
                          <td className="px-2.5 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300">{formatKg(it.reqQty)}</td>
                          <td className="px-2.5 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300">{formatKg(it.greyQty)}</td>
                          <td className="px-2.5 py-2 text-right font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">{formatKg(it.production)}</td>
                          <td className="px-2.5 py-2 text-right tabular-nums text-slate-600 dark:text-slate-300">{formatKg(it.hold)}</td>
                          <td className="px-2.5 py-2 text-right tabular-nums text-rose-600 dark:text-rose-400">{formatKg(it.reject)}</td>
                          <td className="px-2.5 py-2 text-right tabular-nums text-slate-600 dark:text-slate-300">{formatKg(it.itmQty)}</td>
                          <td className="px-2.5 py-2 text-right font-semibold tabular-nums text-amber-700 dark:text-amber-400">{formatKg(it.knitBalance)}</td>
                          <td className="px-2.5 py-2 text-right tabular-nums text-slate-600 dark:text-slate-300">{formatKg(it.avgProdPerDay)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {runningOrder.remarks && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300">
                <strong className="text-slate-900 dark:text-slate-100">Remarks:</strong> {runningOrder.remarks}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // PMC Order Group Details
  const g = pmcGroup!;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`PMC Order Details ${g.orderNo}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {g.orderNo}
              </h2>
              <PmcStatusBadge status={g.primaryStatus} category={g.statusCategory} />
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span>
                Buyer: <strong className="font-semibold text-slate-800 dark:text-slate-200">{g.buyerName}</strong>
              </span>
              <span>
                Team Leader: <strong className="font-semibold text-slate-800 dark:text-slate-200">{g.teamLeader}</strong>
              </span>
              {g.closedDate && (
                <span>
                  Closed Date: <strong className="font-semibold text-slate-800 dark:text-slate-200">{g.closedDate}</strong>
                </span>
              )}
              <span>{g.itemCount} line{g.itemCount === 1 ? '' : 's'}</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onSnip(convertPmcGroupToSnipOrder(g))}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f2942] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#173b5e]"
            >
              <Camera className="h-3.5 w-3.5" />
              Snip Order
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close PMC details modal"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto p-6 space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Total Req QTY
              </div>
              <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
                {formatKg(g.totalReqQty)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Total Grey QTY
              </div>
              <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
                {formatKg(g.totalGreyQty)}
              </div>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 dark:border-emerald-500/30 dark:bg-emerald-500/10">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                Total Production
              </div>
              <div className="mt-1 text-xl font-bold text-emerald-700 tabular-nums dark:text-emerald-300">
                {formatKg(g.totalProduction)}
              </div>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 dark:border-amber-500/30 dark:bg-amber-500/10">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                Total Knit Balance
              </div>
              <div className="mt-1 text-xl font-bold text-amber-700 tabular-nums dark:text-amber-300">
                {formatKg(g.totalKnitBal)}
              </div>
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300">
              <span>Completion (vs Required Qty)</span>
              <span className="tabular-nums">{g.completionPct}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
              <div
                className={`h-full rounded-full ${
                  g.statusCategory === 'complete'
                    ? 'bg-emerald-500'
                    : g.statusCategory === 'cancel'
                    ? 'bg-rose-500'
                    : 'bg-blue-600'
                }`}
                style={{ width: `${g.completionPct}%` }}
              />
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-left text-xs">
                <thead className="bg-slate-100 text-[11px] uppercase tracking-wider text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Color</th>
                    <th className="px-3 py-2.5 font-semibold">Fab. Type</th>
                    <th className="px-3 py-2.5 text-center font-semibold">FGSM</th>
                    <th className="px-3 py-2.5 font-semibold">F.Width</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Req QTY</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Grey QTY</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Production</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Knit Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {g.items.map((it, idx) => (
                    <tr
                      key={it.id}
                      className={idx % 2 === 0 ? 'bg-white dark:bg-slate-900' : 'bg-slate-50/70 dark:bg-slate-800/30'}
                    >
                      <td className="px-3 py-2 font-semibold text-slate-900 dark:text-slate-100">{it.color}</td>
                      <td className="px-3 py-2 text-slate-700 dark:text-slate-200">{it.fabType}</td>
                      <td className="px-3 py-2 text-center tabular-nums text-slate-700 dark:text-slate-300">{it.fgsm}</td>
                      <td className="px-3 py-2 tabular-nums text-slate-700 dark:text-slate-300">{it.fWidth}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300">{formatKg(it.reqQty)}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300">{formatKg(it.greyQty)}</td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">{formatKg(it.production)}</td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums text-amber-700 dark:text-amber-400">{formatKg(it.knitBal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {g.remarks && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300">
              <strong className="text-slate-900 dark:text-slate-100">Remarks:</strong> {g.remarks}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
