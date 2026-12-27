import {
  formatNum1,
  formatWholeKg,
  type RaihanSmartResponsePayload,
} from '../../../shared/raihanSmartEngine.ts';

function StatusPill({ status }: { status: string }) {
  const s = status.toLowerCase();
  const cls = s.includes('complete') || s.includes('close')
    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900'
    : s.includes('cancel') || s.includes('fail') || s.includes('delay')
    ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900'
    : s.includes('pending')
    ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900'
    : 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900';
  return (
    <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold ${cls}`}>
      {status}
    </span>
  );
}

export function RaihanOrderResultCard({ payload }: { payload: RaihanSmartResponsePayload }) {
  const order = payload.orderData;
  const allocs = payload.yarnAllocations ?? [];
  const greyStock = payload.greyStockItems ?? [];
  const greyYarn = payload.greyYarnStockItems ?? [];
  const viewMode = payload.viewMode ?? 'all';
  const rData = (payload.reportData ?? {}) as {
    yarnAllocBalance?: number;
    totalYarnReq?: number;
    totalYarnAlloc?: number;
    pmcStatus?: string | null;
    hasAllocRows?: boolean;
  };

  const showProd = Boolean(order) && (viewMode === 'all' || viewMode === 'production');
  const showAlloc =
    (viewMode === 'all' && (allocs.length > 0 || Boolean(rData.hasAllocRows))) ||
    viewMode === 'allocation';
  const showGreyFabric =
    (viewMode === 'all' && greyStock.length > 0) || viewMode === 'grey_stock';
  const showGreyYarn =
    (viewMode === 'all' && greyYarn.length > 0) || viewMode === 'grey_yarn_stock';

  const reqQty = order?.reqQty ?? 0;
  const greyQty = order?.greyQty ?? 0;
  const prodQty = order?.production ?? 0;
  const balQty = order?.knitBalance ?? 0;
  const pct = greyQty > 0 ? Math.min(100, (prodQty / greyQty) * 100) : 0;

  let secNo = 1;

  // Grey Yarn rollups
  const gyBooking = greyYarn.reduce((s, r) => s + r.bookingQty, 0);
  const gyReq = greyYarn.reduce((s, r) => s + r.yarnRequired, 0);
  const gyRecv = greyYarn.reduce((s, r) => s + r.netReceived, 0);
  const gyIssued = greyYarn.reduce((s, r) => s + r.netIssued, 0);
  const gyStock = greyYarn.reduce((s, r) => s + r.stockQty, 0) || Math.max(0, gyRecv - gyIssued);
  const gyExcess = gyReq > 0 && gyIssued > gyReq ? gyIssued - gyReq : 0;
  const gyBal = gyReq > 0 ? Math.max(0, gyReq - gyIssued) : 0;
  const gyFulfillPct = gyReq > 0 ? (gyRecv / gyReq) * 100 : 0;
  const gyIssuePct = gyReq > 0 ? (gyIssued / gyReq) * 100 : 0;

  // Production rollups
  const prodItems = order ? [...order.items].sort((a, b) => a.color.localeCompare(b.color) || a.fabType.localeCompare(b.fabType)) : [];
  const sumHold = prodItems.reduce((s, i) => s + i.hold, 0);
  const sumRej = prodItems.reduce((s, i) => s + i.reject, 0);

  // Allocation rollup
  const allocTotal = allocs.reduce((s, r) => s + r.allocatedQty, 0);
  const allocBalance = typeof rData.yarnAllocBalance === 'number' ? rData.yarnAllocBalance : null;

  return (
    <div className="space-y-3.5 text-slate-800 dark:text-slate-200">
      {/* Executive Order Header Card */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-900/70 p-3 space-y-2.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Order {order?.orderNo ?? payload.activeOrderNo ?? '—'}
              </span>
              {order && (
                <StatusPill
                  status={rData.pmcStatus ? `PMC ${rData.pmcStatus}` : order.condition}
                />
              )}
              {order && !rData.pmcStatus && (
                <StatusPill status={`OTD: ${order.otdStatus}`} />
              )}
              {payload.filterColor && (
                <span className="rounded bg-blue-100 dark:bg-blue-900/40 px-1.5 py-0.5 text-[10px] font-medium text-blue-800 dark:text-blue-200">
                  Color: {payload.filterColor}
                </span>
              )}
            </div>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[11px] text-slate-600 dark:text-slate-400">
              <span>
                Buyer: <strong className="text-slate-900 dark:text-slate-100">{order?.buyerName ?? payload.greyYarnOrderGroup?.buyerName ?? '—'}</strong>
              </span>
              <span>
                TL: <strong className="text-slate-900 dark:text-slate-100">{order?.teamLeader ?? '—'}</strong>
              </span>
              {order && (
                <span>
                  Lines: <strong className="text-slate-900 dark:text-slate-100">{order.itemCount}</strong>
                </span>
              )}
            </div>
          </div>
          {order && (
            <div className="text-right text-[11px] text-slate-500 dark:text-slate-400">
              <div>Completion</div>
              <div className="font-mono text-sm font-bold tabular-nums text-blue-800 dark:text-blue-300">
                {formatNum1(pct)}%
              </div>
            </div>
          )}
        </div>

        {order && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] px-2.5 py-1.5">
                <div className="text-[10px] text-slate-500">Required</div>
                <div className="font-mono text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {formatWholeKg(reqQty)} <span className="font-normal text-slate-400">kg</span>
                </div>
              </div>
              <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] px-2.5 py-1.5">
                <div className="text-[10px] text-slate-500">Grey Qty</div>
                <div className="font-mono text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {formatWholeKg(greyQty)} <span className="font-normal text-slate-400">kg</span>
                </div>
              </div>
              <div className="rounded-md border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/60 dark:bg-emerald-950/25 px-2.5 py-1.5">
                <div className="text-[10px] text-emerald-700 dark:text-emerald-400">Production</div>
                <div className="font-mono text-xs font-bold tabular-nums text-emerald-800 dark:text-emerald-300">
                  {formatWholeKg(prodQty)} <span className="font-normal opacity-75">kg</span>
                </div>
              </div>
              <div className="rounded-md border border-amber-200 dark:border-amber-900/70 bg-amber-50/60 dark:bg-amber-950/25 px-2.5 py-1.5">
                <div className="text-[10px] text-amber-700 dark:text-amber-400">Knit Balance</div>
                <div className="font-mono text-xs font-bold tabular-nums text-amber-800 dark:text-amber-300">
                  {formatWholeKg(balQty)} <span className="font-normal opacity-75">kg</span>
                </div>
              </div>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div
                className={`h-full rounded-full transition-all ${
                  pct >= 100 ? 'bg-emerald-500' : pct > 0 ? 'bg-blue-600' : 'bg-amber-500'
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </>
        )}
      </div>

      {/* Section: Production Data (Zero horizontal clipping!) */}
      {showProd && prodItems.length > 0 && (
        <div className="space-y-1.5">
          <h4 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
            {secNo++}. Production Data
          </h4>
          <div className="overflow-x-auto rounded-md border border-slate-200 dark:border-slate-800">
            <table className="w-full text-[11px] border-collapse">
              <thead className="bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="px-2 py-1.5 text-left font-semibold border-b border-slate-200 dark:border-slate-800">
                    Color &amp; Fabric
                  </th>
                  <th className="px-2 py-1.5 text-left font-semibold border-b border-slate-200 dark:border-slate-800 whitespace-nowrap">
                    PMC Plan
                  </th>
                  <th className="px-2 py-1.5 text-left font-semibold border-b border-slate-200 dark:border-slate-800 whitespace-nowrap">
                    Actual
                  </th>
                  <th className="px-1.5 py-1.5 text-right font-semibold border-b border-slate-200 dark:border-slate-800">
                    Req
                  </th>
                  <th className="px-1.5 py-1.5 text-right font-semibold border-b border-slate-200 dark:border-slate-800">
                    Grey
                  </th>
                  <th className="px-1.5 py-1.5 text-right font-semibold border-b border-slate-200 dark:border-slate-800">
                    Prod
                  </th>
                  <th className="px-1.5 py-1.5 text-right font-semibold border-b border-slate-200 dark:border-slate-800 whitespace-nowrap">
                    Hold/Rej
                  </th>
                  <th className="px-2 py-1.5 text-right font-semibold border-b border-slate-200 dark:border-slate-800">
                    Balance
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {prodItems.map((it) => (
                  <tr key={it.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/25">
                    <td className="px-2 py-1.5 align-top">
                      <div className="font-semibold text-slate-900 dark:text-slate-100 leading-tight">
                        {it.color || '—'}
                      </div>
                      <div className="text-[10px] text-slate-500 leading-tight mt-0.5">
                        {it.fabType || '—'}
                        {(it.fgsm && it.fgsm !== '—') || (it.fWidth && it.fWidth !== '—')
                          ? ` · ${it.fgsm !== '—' ? `${it.fgsm} GSM` : ''}${it.fgsm !== '—' && it.fWidth !== '—' ? ' / ' : ''}${it.fWidth !== '—' ? `W ${it.fWidth}` : ''}`
                          : ''}
                      </div>
                    </td>
                    <td className="px-2 py-1.5 align-top font-mono text-[10px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      <div>S: {it.pmcKnitStartDate || '—'}</div>
                      <div>E: {it.pmcKnitEndDate || '—'}</div>
                    </td>
                    <td className="px-2 py-1.5 align-top font-mono text-[10px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      <div>S: {it.actualKnitStartDate || '—'}</div>
                      <div>E: {it.actualKnitEndDate || '—'}</div>
                    </td>
                    <td className="px-1.5 py-1.5 text-right align-top font-mono tabular-nums">
                      {formatWholeKg(it.reqQty)}
                    </td>
                    <td className="px-1.5 py-1.5 text-right align-top font-mono tabular-nums">
                      {formatWholeKg(it.greyQty)}
                    </td>
                    <td className="px-1.5 py-1.5 text-right align-top font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                      {formatWholeKg(it.production)}
                    </td>
                    <td className="px-1.5 py-1.5 text-right align-top font-mono text-[10px] tabular-nums text-slate-500 whitespace-nowrap">
                      {formatWholeKg(it.hold)} / {formatWholeKg(it.reject)}
                    </td>
                    <td className="px-2 py-1.5 text-right align-top font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-400">
                      {formatWholeKg(it.knitBalance)}
                    </td>
                  </tr>
                ))}
                <tr className="bg-slate-50 dark:bg-slate-800/50 font-semibold text-slate-900 dark:text-slate-100">
                  <td className="px-2 py-1.5" colSpan={3}>
                    Total ({prodItems.length} line{prodItems.length === 1 ? '' : 's'})
                  </td>
                  <td className="px-1.5 py-1.5 text-right font-mono tabular-nums">
                    {formatWholeKg(reqQty)}
                  </td>
                  <td className="px-1.5 py-1.5 text-right font-mono tabular-nums">
                    {formatWholeKg(greyQty)}
                  </td>
                  <td className="px-1.5 py-1.5 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    {formatWholeKg(prodQty)}
                  </td>
                  <td className="px-1.5 py-1.5 text-right font-mono text-[10px] tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {formatWholeKg(sumHold)} / {formatWholeKg(sumRej)}
                  </td>
                  <td className="px-2 py-1.5 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                    {formatWholeKg(balQty)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Section: Allocated Yarn */}
      {showAlloc && (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
              {secNo++}. Allocated Yarn
            </h4>
            {allocBalance !== null && (
              <span
                className={`text-[10.5px] font-mono tabular-nums font-medium px-2 py-0.5 rounded border ${
                  allocBalance < 0
                    ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700'
                }`}
              >
                Alloc Balance: {formatWholeKg(allocBalance)} kg
              </span>
            )}
          </div>
          {allocs.length === 0 ? (
            <p className="text-xs text-slate-500 italic">
              Looks like there isn&apos;t any positive allocated yarn data with a yarn count for this order.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-md border border-slate-200 dark:border-slate-800">
              <table className="w-full text-[11px] border-collapse">
                <thead className="bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="px-2 py-1.5 text-left font-semibold border-b border-slate-200 dark:border-slate-800">
                      Color &amp; Fabric
                    </th>
                    <th className="px-2 py-1.5 text-left font-semibold border-b border-slate-200 dark:border-slate-800">
                      Allocated Yarn
                    </th>
                    <th className="px-2 py-1.5 text-left font-semibold border-b border-slate-200 dark:border-slate-800">
                      Lot / Spinner
                    </th>
                    <th className="px-2 py-1.5 text-right font-semibold border-b border-slate-200 dark:border-slate-800 whitespace-nowrap">
                      Qty (kg)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {allocs.map((a, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/25">
                      <td className="px-2 py-1.5 align-top">
                        <div className="font-semibold text-slate-900 dark:text-slate-100 leading-tight">
                          {a.color}
                        </div>
                        <div className="text-[10px] text-slate-500 leading-tight mt-0.5">
                          {a.fabType}
                        </div>
                      </td>
                      <td className="px-2 py-1.5 align-top text-slate-700 dark:text-slate-300 break-words max-w-[200px]">
                        {a.allocatedYarn}
                      </td>
                      <td className="px-2 py-1.5 align-top">
                        <div className="font-mono text-[10px] text-slate-700 dark:text-slate-300">
                          {a.lot}
                        </div>
                        <div className="text-[10px] text-slate-500">{a.spinner}</div>
                      </td>
                      <td className="px-2 py-1.5 text-right align-top font-mono tabular-nums font-semibold">
                        {formatWholeKg(a.allocatedQty)}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50 dark:bg-slate-800/50 font-semibold text-slate-900 dark:text-slate-100">
                    <td className="px-2 py-1.5" colSpan={3}>
                      Total ({allocs.length} group{allocs.length === 1 ? '' : 's'})
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono tabular-nums">
                      {formatWholeKg(allocTotal)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Section: Grey Fabric Stock */}
      {showGreyFabric && (
        <div className="space-y-1.5">
          <h4 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
            {secNo++}. Grey Fabric Stock
          </h4>
          {greyStock.length === 0 ? (
            <p className="text-xs text-slate-500 italic">
              Looks like there isn&apos;t any Grey Fabric Stock data for that.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-md border border-slate-200 dark:border-slate-800">
              <table className="w-full text-[11px] border-collapse">
                <thead className="bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="px-2 py-1.5 text-left font-semibold border-b border-slate-200 dark:border-slate-800">
                      Colour &amp; Fabric
                    </th>
                    <th className="px-2 py-1.5 text-left font-semibold border-b border-slate-200 dark:border-slate-800">
                      Unit
                    </th>
                    <th className="px-1.5 py-1.5 text-right font-semibold border-b border-slate-200 dark:border-slate-800">
                      Grey
                    </th>
                    <th className="px-1.5 py-1.5 text-right font-semibold border-b border-slate-200 dark:border-slate-800">
                      Recv
                    </th>
                    <th className="px-1.5 py-1.5 text-right font-semibold border-b border-slate-200 dark:border-slate-800">
                      Issued
                    </th>
                    <th className="px-2 py-1.5 text-right font-semibold border-b border-slate-200 dark:border-slate-800">
                      Stock
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {greyStock.map((g, idx) => (
                    <tr key={idx}>
                      <td className="px-2 py-1.5 align-top">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">{g.colour}</div>
                        <div className="text-[10px] text-slate-500">
                          {g.fabType} · {g.fabStyle}
                        </div>
                      </td>
                      <td className="px-2 py-1.5 align-top text-[10px] font-medium">{g.ownerUnit}</td>
                      <td className="px-1.5 py-1.5 text-right align-top font-mono tabular-nums">
                        {formatWholeKg(g.totalGreyQty)}
                      </td>
                      <td className="px-1.5 py-1.5 text-right align-top font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                        {formatWholeKg(g.netReceivedQty)}
                      </td>
                      <td className="px-1.5 py-1.5 text-right align-top font-mono tabular-nums text-blue-700 dark:text-blue-400">
                        {formatWholeKg(g.netIssuedQty)}
                      </td>
                      <td className="px-2 py-1.5 text-right align-top font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-400">
                        {formatWholeKg(g.stockQty)}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50 dark:bg-slate-800/50 font-semibold text-slate-900 dark:text-slate-100">
                    <td className="px-2 py-1.5" colSpan={2}>
                      Total ({greyStock.length} row{greyStock.length === 1 ? '' : 's'})
                    </td>
                    <td className="px-1.5 py-1.5 text-right font-mono tabular-nums">
                      {formatWholeKg(greyStock.reduce((s, r) => s + r.totalGreyQty, 0))}
                    </td>
                    <td className="px-1.5 py-1.5 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatWholeKg(greyStock.reduce((s, r) => s + r.netReceivedQty, 0))}
                    </td>
                    <td className="px-1.5 py-1.5 text-right font-mono tabular-nums text-blue-700 dark:text-blue-400">
                      {formatWholeKg(greyStock.reduce((s, r) => s + r.netIssuedQty, 0))}
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                      {formatWholeKg(greyStock.reduce((s, r) => s + r.stockQty, 0))}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Section: Grey Yarn Stock (All numbers clearly visible!) */}
      {showGreyYarn && (
        <div className="space-y-2">
          <h4 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
            {secNo++}. Grey Yarn Stock
          </h4>
          {greyYarn.length === 0 ? (
            <p className="text-xs text-slate-500 italic">
              Looks like there isn&apos;t any Grey Yarn Stock data for that.
            </p>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 px-2.5 py-1.5">
                  <div className="text-[10px] text-slate-500">Warehouse Fulfillment</div>
                  <div className="font-mono text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {formatNum1(gyFulfillPct)}%
                  </div>
                </div>
                <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 px-2.5 py-1.5">
                  <div className="text-[10px] text-slate-500">Floor Issue Progress</div>
                  <div className="font-mono text-xs font-bold tabular-nums text-blue-700 dark:text-blue-400">
                    {formatNum1(gyIssuePct)}%
                  </div>
                </div>
                <div className="rounded border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/25 px-2.5 py-1.5">
                  <div className="text-[10px] text-amber-800 dark:text-amber-300">Stock Available</div>
                  <div className="font-mono text-xs font-bold tabular-nums text-amber-900 dark:text-amber-200">
                    {formatWholeKg(gyStock)} kg
                  </div>
                </div>
                <div className="rounded border border-purple-200 dark:border-purple-900/60 bg-purple-50/50 dark:bg-purple-950/25 px-2.5 py-1.5">
                  <div className="text-[10px] text-purple-700 dark:text-purple-300">Issue Balance</div>
                  <div className="font-mono text-xs font-bold tabular-nums text-purple-900 dark:text-purple-200">
                    {formatWholeKg(gyBal)} kg
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto rounded-md border border-slate-200 dark:border-slate-800">
                <table className="w-full text-[11px] border-collapse">
                  <thead className="bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="px-2 py-1.5 text-left font-semibold border-b border-slate-200 dark:border-slate-800">
                        Yarn Count &amp; Lot / Spinner
                      </th>
                      <th className="px-1.5 py-1.5 text-right font-semibold border-b border-slate-200 dark:border-slate-800">
                        Book
                      </th>
                      <th className="px-1.5 py-1.5 text-right font-semibold border-b border-slate-200 dark:border-slate-800">
                        Req
                      </th>
                      <th className="px-1.5 py-1.5 text-right font-semibold border-b border-slate-200 dark:border-slate-800">
                        Recv
                      </th>
                      <th className="px-1.5 py-1.5 text-right font-semibold border-b border-slate-200 dark:border-slate-800">
                        Issued
                      </th>
                      <th className="px-1.5 py-1.5 text-right font-semibold border-b border-slate-200 dark:border-slate-800">
                        Excess
                      </th>
                      <th className="px-1.5 py-1.5 text-right font-semibold border-b border-slate-200 dark:border-slate-800">
                        Stock
                      </th>
                      <th className="px-2 py-1.5 text-right font-semibold border-b border-slate-200 dark:border-slate-800">
                        Bal
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {greyYarn.map((y, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/25">
                        <td className="px-2 py-1.5 align-top max-w-[200px]">
                          <div className="font-medium text-slate-900 dark:text-slate-100 break-words leading-tight">
                            {y.physicalYarnCount}
                          </div>
                          {(y.physicalYarnLot !== '—' || y.spinner !== '—') && (
                            <div className="text-[10px] text-slate-500 mt-0.5 font-mono">
                              Lot: {y.physicalYarnLot} · {y.spinner}
                            </div>
                          )}
                        </td>
                        <td className="px-1.5 py-1.5 text-right align-top font-mono tabular-nums">
                          {formatWholeKg(y.bookingQty)}
                        </td>
                        <td className="px-1.5 py-1.5 text-right align-top font-mono tabular-nums text-indigo-700 dark:text-indigo-400">
                          {formatWholeKg(y.yarnRequired)}
                        </td>
                        <td className="px-1.5 py-1.5 text-right align-top font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                          {formatWholeKg(y.netReceived)}
                        </td>
                        <td className="px-1.5 py-1.5 text-right align-top font-mono tabular-nums text-blue-700 dark:text-blue-400">
                          {formatWholeKg(y.netIssued)}
                        </td>
                        <td className="px-1.5 py-1.5 text-right align-top font-mono tabular-nums text-rose-700 dark:text-rose-400">
                          {formatWholeKg(y.excessIssued)}
                        </td>
                        <td className="px-1.5 py-1.5 text-right align-top font-mono tabular-nums font-semibold text-amber-800 dark:text-amber-300">
                          {formatWholeKg(y.stockQty)}
                        </td>
                        <td className="px-2 py-1.5 text-right align-top font-mono tabular-nums text-purple-700 dark:text-purple-400">
                          {formatWholeKg(y.issuedBalance)}
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-slate-50 dark:bg-slate-800/50 font-semibold text-slate-900 dark:text-slate-100">
                      <td className="px-2 py-1.5">
                        Total ({greyYarn.length} lot{greyYarn.length === 1 ? '' : 's'})
                      </td>
                      <td className="px-1.5 py-1.5 text-right font-mono tabular-nums">{formatWholeKg(gyBooking)}</td>
                      <td className="px-1.5 py-1.5 text-right font-mono tabular-nums text-indigo-700 dark:text-indigo-400">{formatWholeKg(gyReq)}</td>
                      <td className="px-1.5 py-1.5 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{formatWholeKg(gyRecv)}</td>
                      <td className="px-1.5 py-1.5 text-right font-mono tabular-nums text-blue-700 dark:text-blue-400">{formatWholeKg(gyIssued)}</td>
                      <td className="px-1.5 py-1.5 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400">{formatWholeKg(gyExcess)}</td>
                      <td className="px-1.5 py-1.5 text-right font-mono tabular-nums text-amber-800 dark:text-amber-300">{formatWholeKg(gyStock)}</td>
                      <td className="px-2 py-1.5 text-right font-mono tabular-nums text-purple-700 dark:text-purple-400">{formatWholeKg(gyBal)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
