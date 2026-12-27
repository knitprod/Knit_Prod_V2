import { useEffect } from 'react';
import { Camera, X } from 'lucide-react';
import { formatIntKg, type GreyFabricOrderGroup } from '../../../shared/inventoryEngine.ts';
import { CopyOrderButton, StatusTextBadge } from './inventoryUi.tsx';

export function GreyFabricDetailsModal({
  order,
  customColumns,
  hasOwnerUnit,
  onClose,
  onOpenSnip,
}: {
  order: GreyFabricOrderGroup | null;
  customColumns: string[];
  hasOwnerUnit: boolean;
  onClose: () => void;
  onOpenSnip: (o: GreyFabricOrderGroup) => void;
}) {
  useEffect(() => {
    if (!order) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [order, onClose]);

  if (!order) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Grey Fabric Details for ${order.orderNo}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-mono text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {order.orderNo}
              </h2>
              <CopyOrderButton value={order.orderNo} stopPropagation={false} />
              <StatusTextBadge status={order.status} />
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
              <span>{order.buyerName}</span>
              <span aria-hidden="true">·</span>
              <span>Completion: {order.completionDate || '—'}</span>
              <span aria-hidden="true">·</span>
              <span>{order.itemCount} fabric items</span>
              {order.ownerUnits.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Unit: {order.ownerUnits.join(', ')}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenSnip(order)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Camera className="h-3.5 w-3.5" />
              Snip Card
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 gap-3 border-b border-slate-200 bg-slate-50/70 px-5 py-3 sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-900/50">
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Net Received</div>
            <div className="text-base font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
              {formatIntKg(order.totalNetReceived)} <span className="text-[11px] font-medium">Kg</span>
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Net Issued</div>
            <div className="text-base font-bold text-blue-700 tabular-nums dark:text-blue-400">
              {formatIntKg(order.totalNetIssued)} <span className="text-[11px] font-medium">Kg</span>
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Grey Stock</div>
            <div
              className={`text-base font-bold tabular-nums ${
                order.totalGreyStock < 0
                  ? 'text-rose-700 dark:text-rose-400'
                  : 'text-amber-700 dark:text-amber-400'
              }`}
            >
              {formatIntKg(order.totalGreyStock)} <span className="text-[11px] font-medium">Kg</span>
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Issued Fulfillment</div>
            <div className="flex items-center gap-2">
              <span className="text-base font-bold text-slate-900 tabular-nums dark:text-slate-100">
                {order.issuedPct}%
              </span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                <div
                  className={`h-full rounded-full ${
                    order.issuedPct >= 100 ? 'bg-emerald-500' : 'bg-blue-600'
                  }`}
                  style={{ width: `${Math.min(100, Math.max(0, order.issuedPct))}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Layer 2 Breakdown Table */}
        <div className="flex-1 overflow-auto p-5">
          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-slate-100/90 text-[11px] font-semibold text-slate-600 dark:bg-slate-800/90 dark:text-slate-300">
                <tr>
                  <th className="sticky left-0 z-10 bg-slate-100 px-3 py-2.5 dark:bg-slate-800">Colour</th>
                  <th className="px-3 py-2.5">Fabric Type</th>
                  <th className="px-3 py-2.5">Fab Style</th>
                  {hasOwnerUnit && <th className="px-3 py-2.5">Unit</th>}
                  {customColumns.map((col) => (
                    <th key={col} className="px-3 py-2.5 whitespace-nowrap">
                      {col}
                    </th>
                  ))}
                  <th className="px-3 py-2.5 text-right">Total Received</th>
                  <th className="px-3 py-2.5 text-right">Total Issued</th>
                  <th className="px-3 py-2.5 text-right">Total Stock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {order.items.map((it, idx) => (
                  <tr
                    key={it.id}
                    className={
                      idx % 2 === 0
                        ? 'bg-white dark:bg-slate-900'
                        : 'bg-slate-50/60 dark:bg-slate-900/50'
                    }
                  >
                    <td className="sticky left-0 z-10 bg-inherit px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                      {it.colour}
                    </td>
                    <td className="px-3 py-2 text-slate-700 dark:text-slate-300">{it.fabType}</td>
                    <td className="px-3 py-2 text-slate-600 dark:text-slate-400">{it.fabStyle}</td>
                    {hasOwnerUnit && (
                      <td className="px-3 py-2 text-slate-600 dark:text-slate-400">
                        {it.ownerUnit || '—'}
                      </td>
                    )}
                    {customColumns.map((col) => (
                      <td key={col} className="px-3 py-2 text-slate-600 dark:text-slate-400">
                        {it.customFields[col] || '—'}
                      </td>
                    ))}
                    <td className="px-3 py-2 text-right font-medium text-emerald-700 tabular-nums dark:text-emerald-400">
                      {formatIntKg(it.netReceivedQty)}
                    </td>
                    <td className="px-3 py-2 text-right font-medium text-blue-700 tabular-nums dark:text-blue-400">
                      {formatIntKg(it.netIssuedQty)}
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-semibold tabular-nums ${
                        it.stockQty < 0
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {formatIntKg(it.stockQty)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold dark:border-slate-700 dark:bg-slate-800/70">
                <tr>
                  <td
                    colSpan={3 + (hasOwnerUnit ? 1 : 0) + customColumns.length}
                    className="px-3 py-2 text-slate-700 dark:text-slate-200"
                  >
                    Order Subtotal ({order.itemCount} items)
                  </td>
                  <td className="px-3 py-2 text-right text-emerald-700 tabular-nums dark:text-emerald-400">
                    {formatIntKg(order.totalNetReceived)}
                  </td>
                  <td className="px-3 py-2 text-right text-blue-700 tabular-nums dark:text-blue-400">
                    {formatIntKg(order.totalNetIssued)}
                  </td>
                  <td
                    className={`px-3 py-2 text-right tabular-nums ${
                      order.totalGreyStock < 0
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {formatIntKg(order.totalGreyStock)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
          {order.matchedOrderGreyQty > 0 && (
            <p className="mt-3 text-xs text-slate-500 tabular-nums dark:text-slate-400">
              Cross-module reference Grey QTY (Knitting Status / PMC):{' '}
              <strong className="font-semibold text-slate-700 dark:text-slate-200">
                {formatIntKg(order.matchedOrderGreyQty)} Kg
              </strong>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
