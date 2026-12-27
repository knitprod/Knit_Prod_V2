import { useEffect } from 'react';
import { Camera, X } from 'lucide-react';
import { formatYarnNumber, type GreyYarnOrderGroup } from '../../../shared/inventoryEngine.ts';
import { CopyOrderButton, StatusTextBadge } from './inventoryUi.tsx';

export function GreyYarnDetailsModal({
  order,
  onClose,
  onOpenSnip,
}: {
  order: GreyYarnOrderGroup | null;
  onClose: () => void;
  onOpenSnip: (o: GreyYarnOrderGroup) => void;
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
      aria-label={`Grey Yarn Details for ${order.orderNo}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-mono text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {order.orderNo}
              </h2>
              <CopyOrderButton value={order.orderNo} stopPropagation={false} />
              <StatusTextBadge status={order.status} />
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
              <span>{order.buyerName}</span>
              <span aria-hidden="true">·</span>
              <span>Completion: {order.completionDate || '—'}</span>
              <span aria-hidden="true">·</span>
              <span>{order.itemCount} yarn lots</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenSnip(order)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Camera className="h-3.5 w-3.5" />
              Snip Card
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

        {/* 7 Rollup Figures */}
        <div className="grid grid-cols-2 gap-3 border-b border-slate-200 bg-slate-50/70 px-5 py-3 sm:grid-cols-4 lg:grid-cols-7 dark:border-slate-800 dark:bg-slate-900/50">
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Booking QTY</div>
            <div className="text-sm font-bold text-slate-900 tabular-nums dark:text-slate-100">
              {formatYarnNumber(order.totalBookingQty)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Yarn Required</div>
            <div className="text-sm font-bold text-indigo-700 tabular-nums dark:text-indigo-400">
              {formatYarnNumber(order.totalYarnRequired)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Net Received</div>
            <div className="text-sm font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
              {formatYarnNumber(order.totalNetReceived)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Net Issued</div>
            <div className="text-sm font-bold text-blue-700 tabular-nums dark:text-blue-400">
              {formatYarnNumber(order.totalNetIssued)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Excess Issued</div>
            <div className="text-sm font-bold text-rose-700 tabular-nums dark:text-rose-400">
              {formatYarnNumber(order.totalExcessIssued)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Stock QTY</div>
            <div className="text-sm font-bold text-amber-700 tabular-nums dark:text-amber-400">
              {formatYarnNumber(order.totalStockQty)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Issue Balance</div>
            <div className="text-sm font-bold text-purple-700 tabular-nums dark:text-purple-400">
              {formatYarnNumber(order.totalIssuedBalance)}
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-auto p-5">
          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-slate-100 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                <tr>
                  <th className="sticky left-0 z-10 bg-slate-100 px-3 py-2.5 dark:bg-slate-800">
                    Physical Yarn Count
                  </th>
                  <th className="px-3 py-2.5">Physical Yarn Lot</th>
                  <th className="px-3 py-2.5">Spinner</th>
                  <th className="px-3 py-2.5 text-right">Booking QTY</th>
                  <th className="px-3 py-2.5 text-right">Yarn Required</th>
                  <th className="px-3 py-2.5 text-right">Total Received</th>
                  <th className="px-3 py-2.5 text-right">Total Issued</th>
                  <th className="px-3 py-2.5 text-right">Excess Issued</th>
                  <th className="px-3 py-2.5 text-right">Total Stock QTY</th>
                  <th className="px-3 py-2.5 text-right">Issued Balance</th>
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
                      {it.physicalYarnCount}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                      {it.physicalYarnLot}
                    </td>
                    <td className="px-3 py-2 text-slate-700 dark:text-slate-300">{it.spinner}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300">
                      {formatYarnNumber(it.bookingQty)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-indigo-700 dark:text-indigo-400">
                      {formatYarnNumber(it.yarnRequired)}
                    </td>
                    <td className="px-3 py-2 text-right font-medium tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatYarnNumber(it.totalReceived)}
                    </td>
                    <td className="px-3 py-2 text-right font-medium tabular-nums text-blue-700 dark:text-blue-400">
                      {formatYarnNumber(it.totalIssued)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-rose-700 dark:text-rose-400">
                      {formatYarnNumber(it.excessIssued)}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                      {formatYarnNumber(it.totalStockQty)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-purple-700 dark:text-purple-400">
                      {formatYarnNumber(it.issuedBalance)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold dark:border-slate-700 dark:bg-slate-800/70">
                <tr>
                  <td colSpan={3} className="px-3 py-2 text-slate-700 dark:text-slate-200">
                    Order Subtotal ({order.itemCount} yarn lots)
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatYarnNumber(order.totalBookingQty)}</td>
                  <td className="px-3 py-2 text-right text-indigo-700 tabular-nums dark:text-indigo-400">
                    {formatYarnNumber(order.totalYarnRequired)}
                  </td>
                  <td className="px-3 py-2 text-right text-emerald-700 tabular-nums dark:text-emerald-400">
                    {formatYarnNumber(order.totalNetReceived)}
                  </td>
                  <td className="px-3 py-2 text-right text-blue-700 tabular-nums dark:text-blue-400">
                    {formatYarnNumber(order.totalNetIssued)}
                  </td>
                  <td className="px-3 py-2 text-right text-rose-700 tabular-nums dark:text-rose-400">
                    {formatYarnNumber(order.totalExcessIssued)}
                  </td>
                  <td className="px-3 py-2 text-right text-amber-700 tabular-nums dark:text-amber-400">
                    {formatYarnNumber(order.totalStockQty)}
                  </td>
                  <td className="px-3 py-2 text-right text-purple-700 tabular-nums dark:text-purple-400">
                    {formatYarnNumber(order.totalIssuedBalance)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
