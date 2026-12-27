import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, Loader2, X } from 'lucide-react';
import { apiFetch, ApiError } from '../../lib/api.ts';

interface KnittingOrderFormModalProps {
  open: boolean;
  mode: 'running' | 'pmc';
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function KnittingOrderFormModal({
  open,
  mode,
  onClose,
  onSaved,
}: KnittingOrderFormModalProps) {
  const [orderNo, setOrderNo] = useState('');
  const [buyerName, setBuyerName] = useState('');
  const [teamLeader, setTeamLeader] = useState('');
  const [status, setStatus] = useState('Complete');
  const [color, setColor] = useState('');
  const [fabType, setFabType] = useState('');
  const [fgsm, setFgsm] = useState('');
  const [fWidth, setFWidth] = useState('');
  const [reqQty, setReqQty] = useState('');
  const [greyQty, setGreyQty] = useState('');
  const [production, setProduction] = useState('');
  const [closedDate, setClosedDate] = useState('');
  const [remarks, setRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setOrderNo('');
    setBuyerName('');
    setTeamLeader('');
    setStatus('Complete');
    setColor('');
    setFabType('');
    setFgsm('');
    setFWidth('');
    setReqQty('');
    setGreyQty('');
    setProduction('');
    setClosedDate('');
    setRemarks('');
    setError('');
  }, [open, mode]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const trimmedOrder = orderNo.trim();
    const trimmedBuyer = buyerName.trim();
    if (!trimmedOrder) {
      setError('Order No. is required.');
      return;
    }
    if (!trimmedBuyer) {
      setError('Buyer Name is required.');
      return;
    }

    setSubmitting(true);
    try {
      const g = Number(greyQty) || 0;
      const p = Number(production) || 0;
      if (mode === 'running') {
        await apiFetch('/api/knitting-status/running-orders', {
          method: 'POST',
          body: JSON.stringify({
            orderNo: trimmedOrder,
            buyerName: trimmedBuyer,
            teamLeader: teamLeader.trim() || 'Unassigned',
            reqQty: Number(reqQty) || 0,
            greyQty: g,
            production: p,
            knitBalance: Math.max(0, g - p),
            remarks: remarks.trim(),
          }),
        });
        onSaved(`Created Running Order ${trimmedOrder}.`);
      } else {
        await apiFetch('/api/knitting-status/pmc', {
          method: 'POST',
          body: JSON.stringify({
            status,
            orderNo: trimmedOrder,
            buyerName: trimmedBuyer,
            teamLeader: teamLeader.trim() || 'Unassigned',
            color: color.trim(),
            fabType: fabType.trim(),
            fgsm: fgsm.trim(),
            fWidth: fWidth.trim(),
            reqQty: Number(reqQty) || 0,
            greyQty: g,
            production: p,
            knitBal: Math.max(0, g - p),
            closedDate: closedDate.trim(),
            remarks: remarks.trim(),
          }),
        });
        onSaved(`Added PMC record for Order ${trimmedOrder}.`);
      }
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Unable to save order.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'running' ? 'New Running Order' : 'New PMC Record'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {mode === 'running' ? 'New Running Order' : 'New Textile Close PMC Record'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {mode === 'running'
                ? 'Enforces strict case-insensitive unique Order No.'
                : 'Prevents duplicate (Order No., Color, Fab. Type, FGSM, F.Width) lines.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Order No. *
              </label>
              <input
                type="text"
                required
                value={orderNo}
                onChange={(e) => setOrderNo(e.target.value)}
                placeholder="e.g. EWO-123456"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Buyer Name *
              </label>
              <input
                type="text"
                required
                value={buyerName}
                onChange={(e) => setBuyerName(e.target.value)}
                placeholder="Buyer"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Team Leader
              </label>
              <input
                type="text"
                value={teamLeader}
                onChange={(e) => setTeamLeader(e.target.value)}
                placeholder="Team Leader"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            {mode === 'pmc' && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Status
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="Complete">Complete</option>
                  <option value="Running">Running</option>
                  <option value="Cancelled">Cancelled</option>
                </select>
              </div>
            )}
          </div>

          {mode === 'pmc' && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">Color</label>
                <input
                  type="text"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">Fab. Type</label>
                <input
                  type="text"
                  value={fabType}
                  onChange={(e) => setFabType(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">FGSM</label>
                <input
                  type="text"
                  value={fgsm}
                  onChange={(e) => setFgsm(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">F.Width</label>
                <input
                  type="text"
                  value={fWidth}
                  onChange={(e) => setFWidth(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Req. Qty (Kg)
              </label>
              <input
                type="number"
                step="0.01"
                value={reqQty}
                onChange={(e) => setReqQty(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Grey Qty (Kg)
              </label>
              <input
                type="number"
                step="0.01"
                value={greyQty}
                onChange={(e) => setGreyQty(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Production (Kg)
              </label>
              <input
                type="number"
                step="0.01"
                value={production}
                onChange={(e) => setProduction(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs tabular-nums dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          {mode === 'pmc' && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Closed Date
              </label>
              <input
                type="date"
                value={closedDate}
                onChange={(e) => setClosedDate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Remarks
            </label>
            <textarea
              rows={2}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Optional note..."
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f2942] px-4 py-2 text-xs font-semibold text-white hover:bg-[#173b5e] disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {mode === 'running' ? 'Create Order' : 'Save PMC Record'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
