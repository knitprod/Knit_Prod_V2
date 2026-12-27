import { useRef } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Eye,
  Layers,
  PlayCircle,
  X,
} from 'lucide-react';
import { formatKg } from '../../../shared/constants.ts';
import type { OrderStatusCondition, OrderStatusRecord } from '../../../shared/types.ts';
import { SnipButton } from '../../components/ui/SnipButton.tsx';

function fmtInt(v: number): string {
  if (!Number.isFinite(v)) return '0';
  return Math.round(v).toLocaleString('en-US');
}

function fmtOpt(v: number): string {
  if (!Number.isFinite(v) || v === 0) return '–';
  return Math.round(v).toLocaleString('en-US');
}

export function ConditionBadge({ condition }: { condition: OrderStatusCondition }) {
  if (condition === 'complete') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
        <CheckCircle2 className="h-3 w-3" />
        Complete
      </span>
    );
  }
  if (condition === 'pending') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300 whitespace-nowrap">
        <Clock className="h-3 w-3" />
        Pending
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 dark:border-blue-800/80 bg-blue-50 dark:bg-blue-950/40 px-2.5 py-0.5 text-[11px] font-medium text-blue-700 dark:text-blue-300 whitespace-nowrap">
      <PlayCircle className="h-3 w-3" />
      Running
    </span>
  );
}

export function OrderAccordionRow({
  order,
  expanded,
  onToggle,
  onViewDetails,
}: {
  order: OrderStatusRecord;
  expanded: boolean;
  onToggle: () => void;
  onViewDetails: () => void;
}) {
  const rowWrapRef = useRef<HTMLDivElement | null>(null);
  const specRef = useRef<HTMLDivElement | null>(null);

  return (
    <div
      ref={rowWrapRef}
      className="border-b border-slate-200/80 dark:border-slate-800 last:border-b-0 bg-white dark:bg-[#0f1623]"
    >
      {/* Main Summary Row */}
      <div
        role="button"
        tabIndex={0}
        onClick={onToggle}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onToggle();
          }
        }}
        className="grid grid-cols-[28px_132px_100px_135px_125px_120px_120px_82px_82px_90px_92px_138px] items-center gap-2 px-3 py-3 text-xs hover:bg-slate-50/90 dark:hover:bg-slate-800/35 cursor-pointer transition-colors"
      >
        <div className="flex items-center justify-center text-slate-400">
          {expanded ? (
            <ChevronDown className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          ) : (
            <ChevronRight className="h-4 w-4" />
          )}
        </div>

        <div className="flex items-center gap-1.5 min-w-0">
          <span className="font-mono text-[13px] font-bold text-slate-900 dark:text-slate-100 truncate">
            {order.orderNo}
          </span>
          <span className="shrink-0 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:text-slate-300 tabular-nums">
            {order.itemCount} {order.itemCount === 1 ? 'item' : 'items'}
          </span>
        </div>

        <div>
          <ConditionBadge condition={order.condition} />
        </div>

        <div className="font-medium text-slate-800 dark:text-slate-200 leading-snug truncate" title={order.buyerName}>
          {order.buyerName}
        </div>

        <div className="text-slate-600 dark:text-slate-300 truncate" title={order.teamLeader}>
          {order.teamLeader}
        </div>

        <div className="font-mono text-[11px] leading-tight text-slate-500 dark:text-slate-400 tabular-nums">
          <div>
            <span className="text-[10px] uppercase text-slate-400 mr-1">PMC:</span>
            {order.pmcStartDate || '–'}
          </div>
          <div>
            <span className="text-[10px] uppercase text-slate-400 mr-1">ACT:</span>
            <span className="text-slate-700 dark:text-slate-200">{order.actualStartDate || '–'}</span>
          </div>
        </div>

        <div className="font-mono text-[11px] leading-tight text-slate-500 dark:text-slate-400 tabular-nums">
          <div>
            <span className="text-[10px] uppercase text-slate-400 mr-1">PMC:</span>
            {order.pmcEndDate || '–'}
          </div>
          <div>
            <span className="text-[10px] uppercase text-slate-400 mr-1">ACT:</span>
            <span className="text-slate-700 dark:text-slate-200">{order.actualEndDate || '–'}</span>
          </div>
        </div>

        <div className="text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
          {fmtInt(order.reqQty)}
        </div>

        <div className="text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
          {fmtInt(order.greyQty)}
        </div>

        <div className="text-right font-mono tabular-nums font-semibold text-indigo-700 dark:text-indigo-400">
          {fmtInt(order.production)}
        </div>

        <div className="text-right font-mono tabular-nums font-semibold text-amber-600 dark:text-amber-400">
          {fmtInt(order.knitBalance)}
        </div>

        <div
          className="flex items-center justify-end gap-1.5"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={onViewDetails}
            className="inline-flex items-center gap-1 rounded-md border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/70 dark:bg-indigo-950/40 px-2 py-1 text-[11px] font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors"
          >
            <Eye className="h-3 w-3" />
            View
          </button>
          <SnipButton
            targetRef={rowWrapRef}
            filename={`order-${order.orderNo}`}
            label="Snip"
            className="px-2 py-1 text-[11px] border-indigo-200 dark:border-indigo-800/80 text-indigo-700 dark:text-indigo-300"
          />
        </div>
      </div>

      {/* Expanded Color-Wise Fabric & Knitting Specifications */}
      {expanded && (
        <div
          ref={specRef}
          className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-[#0a101d] px-4 py-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2 text-xs">
              <Layers className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span className="font-semibold uppercase tracking-wide text-indigo-800 dark:text-indigo-300">
                Color-Wise Fabric & Knitting Specifications for Order {order.orderNo}
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                ({order.itemCount} color {order.itemCount === 1 ? 'specification' : 'specifications'})
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <SnipButton
                targetRef={specRef}
                filename={`order-specs-${order.orderNo}`}
                label="Snipping Tool"
                className="px-2.5 py-1 text-[11px] border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300"
              />
              <button
                type="button"
                onClick={onViewDetails}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <Eye className="h-3 w-3 text-indigo-600 dark:text-indigo-400" />
                Full Details View
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623]">
            <table className="w-full min-w-[1160px] text-[11px]">
              <thead className="bg-slate-50 dark:bg-slate-900/90 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-3 py-2 text-left">Color</th>
                  <th className="px-2 py-2 text-left">M/C Type</th>
                  <th className="px-2 py-2 text-left">Fab. Type</th>
                  <th className="px-2 py-2 text-right">FGSM</th>
                  <th className="px-2 py-2 text-right">F. Width</th>
                  <th className="px-2 py-2 text-left min-w-[180px]">Yarn Count</th>
                  <th className="px-2 py-2 text-left">Gauge & Dia</th>
                  <th className="px-2 py-2 text-left">
                    Knit Start Date
                    <span className="block font-normal lowercase text-[9px] text-slate-400">
                      pmc / act
                    </span>
                  </th>
                  <th className="px-2 py-2 text-left">
                    Knit End Date
                    <span className="block font-normal lowercase text-[9px] text-slate-400">
                      pmc / act
                    </span>
                  </th>
                  <th className="px-2 py-2 text-right">Req. Qty</th>
                  <th className="px-2 py-2 text-right">Grey Qty</th>
                  <th className="px-2 py-2 text-right">Production</th>
                  <th className="px-2 py-2 text-right">Hold</th>
                  <th className="px-2 py-2 text-right">Reject</th>
                  <th className="px-2 py-2 text-right">ITM Qty</th>
                  <th className="px-2 py-2 text-right">Knit Balance</th>
                  <th className="px-3 py-2 text-right">Avg. Prod/Day</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {order.items.map((it) => (
                  <tr key={it.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-3 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                      {it.color}
                    </td>
                    <td className="px-2 py-2.5 text-slate-700 dark:text-slate-300">{it.mcType}</td>
                    <td className="px-2 py-2.5 text-slate-700 dark:text-slate-300">{it.fabType}</td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums">{it.fgsm}</td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums">{it.fWidth}</td>
                    <td className="px-2 py-2.5 text-slate-600 dark:text-slate-300 max-w-[240px] leading-snug">
                      {it.yarnCount}
                    </td>
                    <td className="px-2 py-2.5 font-mono tabular-nums">{it.gaugeDia}</td>
                    <td className="px-2 py-2.5 font-mono tabular-nums text-[10px] leading-tight text-slate-500">
                      {it.pmcKnitStartDate && <div>PMC: {it.pmcKnitStartDate}</div>}
                      <div>ACT: {it.actualKnitStartDate || '–'}</div>
                    </td>
                    <td className="px-2 py-2.5 font-mono tabular-nums text-[10px] leading-tight text-slate-500">
                      {it.pmcKnitEndDate && <div>PMC: {it.pmcKnitEndDate}</div>}
                      <div>ACT: {it.actualKnitEndDate || '–'}</div>
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums font-medium">
                      {fmtInt(it.reqQty)}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums font-medium">
                      {fmtInt(it.greyQty)}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums font-semibold text-indigo-700 dark:text-indigo-400">
                      {fmtOpt(it.production)}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">
                      {fmtOpt(it.hold)}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400">
                      {fmtOpt(it.reject)}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums text-slate-500">
                      {fmtOpt(it.itmQty)}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono tabular-nums font-semibold text-amber-600 dark:text-amber-400">
                      {fmtInt(it.knitBalance)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {it.avgProdPerDay > 0 ? formatKg(it.avgProdPerDay) : '–'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export function OrderDetailsModal({
  order,
  onClose,
}: {
  order: OrderStatusRecord;
  onClose: () => void;
}) {
  const modalRef = useRef<HTMLDivElement | null>(null);
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[1px] p-4"
      onClick={onClose}
    >
      <div
        ref={modalRef}
        className="w-full max-w-5xl max-h-[88vh] flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Order {order.orderNo}
            </h3>
            <ConditionBadge condition={order.condition} />
            <span className="text-xs text-slate-500">
              {order.buyerName} · TL: {order.teamLeader}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <SnipButton targetRef={modalRef} filename={`order-details-${order.orderNo}`} label="Snip" />
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto p-5 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
              <div className="text-[11px] text-slate-500">Req. Qty</div>
              <div className="font-mono text-base font-bold tabular-nums">{fmtInt(order.reqQty)} Kg</div>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
              <div className="text-[11px] text-slate-500">Grey Qty</div>
              <div className="font-mono text-base font-bold tabular-nums">{fmtInt(order.greyQty)} Kg</div>
            </div>
            <div className="rounded-lg border border-indigo-200 dark:border-indigo-900 bg-indigo-50/50 dark:bg-indigo-950/30 p-3">
              <div className="text-[11px] text-indigo-700 dark:text-indigo-300">Production</div>
              <div className="font-mono text-base font-bold tabular-nums text-indigo-700 dark:text-indigo-300">
                {fmtInt(order.production)} Kg
              </div>
            </div>
            <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50/50 dark:bg-amber-950/30 p-3">
              <div className="text-[11px] text-amber-700 dark:text-amber-300">Knit Balance</div>
              <div className="font-mono text-base font-bold tabular-nums text-amber-700 dark:text-amber-300">
                {fmtInt(order.knitBalance)} Kg
              </div>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-900 text-[11px] text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-3 py-2 text-left">Color</th>
                  <th className="px-2 py-2 text-left">Fab. Type</th>
                  <th className="px-2 py-2 text-right">FGSM</th>
                  <th className="px-2 py-2 text-right">Width</th>
                  <th className="px-2 py-2 text-left">Gauge & Dia</th>
                  <th className="px-2 py-2 text-right">Req.</th>
                  <th className="px-2 py-2 text-right">Grey</th>
                  <th className="px-2 py-2 text-right">Prod.</th>
                  <th className="px-2 py-2 text-right">Bal.</th>
                  <th className="px-3 py-2 text-left">Status / OTD</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {order.items.map((it) => (
                  <tr key={it.id}>
                    <td className="px-3 py-2 font-medium">{it.color}</td>
                    <td className="px-2 py-2">{it.fabType}</td>
                    <td className="px-2 py-2 text-right font-mono tabular-nums">{it.fgsm}</td>
                    <td className="px-2 py-2 text-right font-mono tabular-nums">{it.fWidth}</td>
                    <td className="px-2 py-2 font-mono">{it.gaugeDia}</td>
                    <td className="px-2 py-2 text-right font-mono tabular-nums">{fmtInt(it.reqQty)}</td>
                    <td className="px-2 py-2 text-right font-mono tabular-nums">{fmtInt(it.greyQty)}</td>
                    <td className="px-2 py-2 text-right font-mono tabular-nums text-indigo-700 dark:text-indigo-400">
                      {fmtInt(it.production)}
                    </td>
                    <td className="px-2 py-2 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">
                      {fmtInt(it.knitBalance)}
                    </td>
                    <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                      {it.otdStatus || it.status || '–'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {order.remarks && (
            <div className="text-xs text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-900 rounded-md px-3 py-2">
              <strong className="text-slate-800 dark:text-slate-200">Remarks:</strong> {order.remarks}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
