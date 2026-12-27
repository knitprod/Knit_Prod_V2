import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertCircle, Factory, Layers, Plus, Save, Trash2, Wrench, X } from 'lucide-react';
import {
  normalizeCanonicalUnit,
  type CanonicalUnitSpec,
} from '../../../shared/dashboardCalcEngine.ts';
import {
  CANONICAL_FLOOR_LIST,
  computeLedgerRecord,
  createEmptyLedgerInput,
  deriveYearMonthFromDate,
  isSubContactFloor,
  parseSparePartsToRows,
  serializeSpareParts,
  validateLedgerRecord,
  type ProductionLedgerRecord,
  type SparePartRow,
} from '../../../shared/productionLedgerSchema.ts';
import { apiFetch } from '../../lib/api.ts';

interface ProductionRecordModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialRecord: ProductionLedgerRecord | null;
  factoryUnits: CanonicalUnitSpec[];
  allowedUnitsCanon: Set<string> | null;
  onClose: () => void;
  onSaved: (record: ProductionLedgerRecord, mode: 'create' | 'edit') => void;
}

const INPUT_CLASS =
  'h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900 tabular-nums outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-100 disabled:text-slate-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:disabled:bg-slate-800/60';
const LABEL_CLASS =
  'mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400';
const AUTO_BOX =
  'flex h-9 items-center justify-end rounded-lg border border-dashed border-slate-300 bg-slate-50 px-2.5 font-mono text-sm font-semibold tabular-nums text-slate-700 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-200';

function numVal(v: string): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function ProductionRecordModal({
  open,
  mode,
  initialRecord,
  factoryUnits,
  allowedUnitsCanon,
  onClose,
  onSaved,
}: ProductionRecordModalProps) {
  const availableFloors = useMemo(() => {
    const base = [...CANONICAL_FLOOR_LIST];
    if (!allowedUnitsCanon) return base;
    return base.filter((f) => allowedUnitsCanon.has(normalizeCanonicalUnit(f)));
  }, [allowedUnitsCanon]);

  const [form, setForm] = useState<Partial<ProductionLedgerRecord>>(() =>
    createEmptyLedgerInput(availableFloors[0] ?? 'EFL')
  );
  const [spareRows, setSpareRows] = useState<SparePartRow[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (mode === 'edit' && initialRecord) {
      setForm({ ...initialRecord });
      setSpareRows(
        parseSparePartsToRows(initialRecord.otherSparePartsName, initialRecord.otherSparePartsQty)
      );
    } else {
      const defFloor = availableFloors[0] ?? 'EFL';
      setForm(createEmptyLedgerInput(defFloor));
      setSpareRows([]);
    }
    setErrors([]);
    setSaving(false);
  }, [open, mode, initialRecord, availableFloors]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, saving, onClose]);

  const unitMasterRows = useMemo(
    () =>
      factoryUnits.map((u) => ({
        unit_name: u.code,
        production_capacity: u.dailyCapacityKg,
        total_machine: u.totalMachines,
        avg_prod_per_machine: u.avgProdPerMc,
        target_efficiency: u.targetEfficiency,
        display_order: u.displayOrder,
      })),
    [factoryUnits]
  );

  const preview = useMemo(
    () => computeLedgerRecord(form, unitMasterRows, spareRows),
    [form, unitMasterRows, spareRows]
  );

  const isSub = isSubContactFloor(form.floor);
  const spareSerialized = useMemo(() => serializeSpareParts(spareRows), [spareRows]);

  if (!open) return null;

  const setField = <K extends keyof ProductionLedgerRecord>(
    key: K,
    value: ProductionLedgerRecord[K]
  ) => {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'date' && typeof value === 'string') {
        const d = deriveYearMonthFromDate(value);
        next.year = d.year;
        next.month = d.month;
      }
      if (key === 'floor' && typeof value === 'string') {
        next.unit = isSubContactFloor(value) ? 'Sub-Contact' : 'In-House';
      }
      return next;
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const candidate: Partial<ProductionLedgerRecord> = {
      ...preview,
      otherSparePartsName: spareSerialized.name,
      otherSparePartsQty: spareSerialized.qty,
    };

    const validationErrors = validateLedgerRecord(candidate, { allowedUnitsCanon });
    if (validationErrors.length > 0) {
      setErrors(validationErrors);
      return;
    }

    setErrors([]);
    setSaving(true);
    try {
      const endpoint =
        mode === 'edit' && initialRecord?.id
          ? `/api/production-ledger/${encodeURIComponent(initialRecord.id)}`
          : '/api/production-ledger';
      const method = mode === 'edit' ? 'PATCH' : 'POST';
      const res = await apiFetch<{ record: ProductionLedgerRecord }>(endpoint, {
        method,
        body: JSON.stringify(candidate),
      });
      onSaved(res.record, mode);
    } catch (err) {
      setErrors([err instanceof Error ? err.message : 'Unable to save production record.']);
    } finally {
      setSaving(false);
    }
  };

  const specInfo = factoryUnits.find(
    (u) => u.code === normalizeCanonicalUnit(preview.floor)
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-2 backdrop-blur-[2px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ledger-modal-title"
    >
      <form
        onSubmit={handleSubmit}
        className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      >
        {/* Sticky Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5 dark:border-slate-700 dark:bg-slate-800/70">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white">
              <Factory className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2
                  id="ledger-modal-title"
                  className="truncate text-base font-bold text-slate-900 dark:text-white"
                >
                  {mode === 'edit' ? 'Edit Production Entry' : 'Add Production Entry'}
                </h2>
                <span
                  className={`rounded-md px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${
                    isSub
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                      : 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300'
                  }`}
                >
                  {isSub ? 'Sub-Contact Mode' : 'In-House Mode'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {preview.floor}
                {!isSub && specInfo
                  ? ` · ${specInfo.totalMachines} MC · ${specInfo.dailyCapacityKg.toLocaleString()} Kg/day · ${specInfo.avgProdPerMc} Kg/MC`
                  : ' · External factory logistics & circular achievement'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-white"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Sticky 6-Card Live KPI Preview Strip */}
        <div className="grid shrink-0 grid-cols-2 gap-2 border-b border-slate-200 bg-white px-5 py-2.5 dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800/60">
            <div className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
              Total Prod
            </div>
            <div className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white">
              {preview.totalProduction.toLocaleString()} <span className="text-[10px] font-normal">Kg</span>
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800/60">
            <div className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
              Bulk / Sample
            </div>
            <div className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white">
              {preview.bulkProd.toLocaleString()}
              <span className="text-[11px] font-normal text-slate-500">
                /{preview.sampleProd.toLocaleString()}
              </span>
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800/60">
            <div className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
              {isSub ? 'Achv. Circular' : 'Efficiency'}
            </div>
            <div className="font-mono text-sm font-bold tabular-nums text-blue-700 dark:text-blue-400">
              {(isSub ? preview.achievmentCircular : preview.efficiency).toFixed(2)}%
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800/60">
            <div className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
              {isSub ? 'Prod / MC' : 'Cap. Util'}
            </div>
            <div className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white">
              {isSub ? `${preview.proPerMc} Kg` : `${preview.capacityUtilization.toFixed(2)}%`}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800/60">
            <div className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
              {isSub ? 'Running MC' : 'Active / Idle'}
            </div>
            <div className="font-mono text-sm font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
              {isSub
                ? `${preview.runningMachine} MC`
                : `${preview.runningBulk + preview.runningSample} / ${preview.idleMc}`}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800/60">
            <div className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
              Rej / Absent
            </div>
            <div className="font-mono text-sm font-bold tabular-nums text-rose-700 dark:text-rose-400">
              {preview.rejectPct.toFixed(2)}%
              <span className="text-[11px] font-normal text-slate-500">
                {' '}/ {preview.absentPct.toFixed(1)}%
              </span>
            </div>
          </div>
        </div>

        {/* Scrollable Sections */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {/* Section 1: Identity & Date */}
          <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-700/80">
            <h3 className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              <Layers className="h-3.5 w-3.5 text-blue-600" />
              1. Identity &amp; Date
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div>
                <label className={LABEL_CLASS}>Date *</label>
                <input
                  type="date"
                  required
                  value={String(form.date ?? '')}
                  onChange={(e) => setField('date', e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>Floor / Unit *</label>
                <select
                  value={String(form.floor ?? '')}
                  onChange={(e) => setField('floor', e.target.value)}
                  className={INPUT_CLASS}
                >
                  {availableFloors.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={LABEL_CLASS}>Unit Type (Auto)</label>
                <div className={AUTO_BOX + ' justify-start'}>{preview.unit}</div>
              </div>
              <div>
                <label className={LABEL_CLASS}>Year (Auto)</label>
                <div className={AUTO_BOX + ' justify-center'}>{preview.year || '—'}</div>
              </div>
              <div>
                <label className={LABEL_CLASS}>Month (Auto)</label>
                <div className={AUTO_BOX + ' justify-center'}>{preview.month || '—'}</div>
              </div>
            </div>
          </section>

          {/* Section 2: Production & Targets */}
          <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-700/80">
            <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              2. Production &amp; Targets (Kg)
            </h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <label className={LABEL_CLASS}>Target Total *</label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={form.target ?? 0}
                  onChange={(e) => setField('target', numVal(e.target.value))}
                  className={INPUT_CLASS}
                />
              </div>
              {isSub ? (
                <div>
                  <label className={LABEL_CLASS}>Total Production *</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={form.totalProduction ?? 0}
                    onChange={(e) => setField('totalProduction', numVal(e.target.value))}
                    className={INPUT_CLASS}
                  />
                </div>
              ) : (
                <>
                  <div>
                    <label className={LABEL_CLASS}>Shift A</label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={form.shiftA ?? 0}
                      onChange={(e) => setField('shiftA', numVal(e.target.value))}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Shift B</label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={form.shiftB ?? 0}
                      onChange={(e) => setField('shiftB', numVal(e.target.value))}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS}>Shift C</label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={form.shiftC ?? 0}
                      onChange={(e) => setField('shiftC', numVal(e.target.value))}
                      className={INPUT_CLASS}
                    />
                  </div>
                </>
              )}
              <div>
                <label className={LABEL_CLASS}>Sample Prod.</label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={form.sampleProd ?? 0}
                  onChange={(e) => setField('sampleProd', numVal(e.target.value))}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>Total Production (Auto)</label>
                <div className={AUTO_BOX}>{preview.totalProduction.toLocaleString()}</div>
              </div>
              <div>
                <label className={LABEL_CLASS}>Target Bulk (Auto)</label>
                <div className={AUTO_BOX}>{preview.targetBulk.toLocaleString()}</div>
              </div>
              <div>
                <label className={LABEL_CLASS}>Bulk Prod. (Auto)</label>
                <div className={AUTO_BOX}>{preview.bulkProd.toLocaleString()}</div>
              </div>
            </div>
          </section>

          {/* Section 3: Machines & Performance OR Sub-Contact Logistics */}
          {isSub ? (
            <section className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 dark:border-amber-900/50 dark:bg-amber-950/20">
              <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-amber-900 dark:text-amber-300">
                3. Sub-Contact Logistics &amp; Circular Metrics
              </h3>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <label className={LABEL_CLASS}>Production-Flat Knit</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={form.productionFlatKnit ?? 0}
                    onChange={(e) => setField('productionFlatKnit', numVal(e.target.value))}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Achievment-Circular (Auto)</label>
                  <div className={AUTO_BOX}>{preview.achievmentCircular.toFixed(2)}%</div>
                </div>
                <div>
                  <label className={LABEL_CLASS}>OTD</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={form.otd ?? 0}
                    onChange={(e) => setField('otd', numVal(e.target.value))}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Yarn Issued (Kg)</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={form.yarnIssued ?? 0}
                    onChange={(e) => setField('yarnIssued', numVal(e.target.value))}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Total Running Factories</label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={form.totalRunningFactories ?? 0}
                    onChange={(e) => setField('totalRunningFactories', numVal(e.target.value))}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Running Machine</label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={form.runningMachine ?? 0}
                    onChange={(e) => setField('runningMachine', numVal(e.target.value))}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Number Vehicles</label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={form.numberVehicles ?? 0}
                    onChange={(e) => setField('numberVehicles', numVal(e.target.value))}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Fabric Return (Kg)</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={form.fabricReturn ?? 0}
                    onChange={(e) => setField('fabricReturn', numVal(e.target.value))}
                    className={INPUT_CLASS}
                  />
                </div>
              </div>
            </section>
          ) : (
            <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-700/80">
              <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                3. Machines &amp; Auto Performance Metrics
              </h3>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
                <div>
                  <label className={LABEL_CLASS}>Running Bulk MC</label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={form.runningBulk ?? 0}
                    onChange={(e) => setField('runningBulk', numVal(e.target.value))}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Running Sample MC</label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={form.runningSample ?? 0}
                    onChange={(e) => setField('runningSample', numVal(e.target.value))}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Idle Mc (Auto)</label>
                  <div className={AUTO_BOX}>{preview.idleMc}</div>
                </div>
                <div>
                  <label className={LABEL_CLASS}>Machine Util %</label>
                  <div className={AUTO_BOX}>{preview.machineUtilization.toFixed(2)}%</div>
                </div>
                <div>
                  <label className={LABEL_CLASS}>Idle Mc %</label>
                  <div className={AUTO_BOX}>{preview.idleMcPct.toFixed(2)}%</div>
                </div>
                <div>
                  <label className={LABEL_CLASS}>Idle Prod (Kg)</label>
                  <div className={AUTO_BOX}>{preview.idleProduction.toLocaleString()}</div>
                </div>
                <div>
                  <label className={LABEL_CLASS}>Efficiency %</label>
                  <div className={AUTO_BOX}>{preview.efficiency.toFixed(2)}%</div>
                </div>
                <div>
                  <label className={LABEL_CLASS}>Pro Per Mc</label>
                  <div className={AUTO_BOX}>{preview.proPerMc.toFixed(1)}</div>
                </div>
                <div>
                  <label className={LABEL_CLASS}>Loss For Eff (Kg)</label>
                  <div className={AUTO_BOX}>{preview.productionLossForEff.toLocaleString()}</div>
                </div>
                <div>
                  <label className={LABEL_CLASS}>Loss For Sample</label>
                  <div className={AUTO_BOX}>{preview.prodLossForSample.toLocaleString()}</div>
                </div>
                <div>
                  <label className={LABEL_CLASS}>Capacity Util %</label>
                  <div className={AUTO_BOX}>{preview.capacityUtilization.toFixed(2)}%</div>
                </div>
              </div>
            </section>
          )}

          {/* Section 4 & 5: Quality & Manpower */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-700/80">
              <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                4. Quality &amp; Scrap
              </h3>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div>
                  <label className={LABEL_CLASS}>Reject (Kg)</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={form.reject ?? 0}
                    onChange={(e) => setField('reject', numVal(e.target.value))}
                    className={INPUT_CLASS}
                  />
                  <div className="mt-1 text-right font-mono text-[11px] text-slate-500">
                    {preview.rejectPct.toFixed(2)}%
                  </div>
                </div>
                <div>
                  <label className={LABEL_CLASS}>Hold (Kg)</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={form.hold ?? 0}
                    onChange={(e) => setField('hold', numVal(e.target.value))}
                    className={INPUT_CLASS}
                  />
                  <div className="mt-1 text-right font-mono text-[11px] text-slate-500">
                    {preview.holdPct.toFixed(2)}%
                  </div>
                </div>
                <div>
                  <label className={LABEL_CLASS}>Jhute/Cutpcs (Kg)</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={form.jhuteCutpcs ?? 0}
                    onChange={(e) => setField('jhuteCutpcs', numVal(e.target.value))}
                    className={INPUT_CLASS}
                  />
                  <div className="mt-1 text-right font-mono text-[11px] text-slate-500">
                    {preview.jhuteCutpcsPct.toFixed(2)}%
                  </div>
                </div>
              </div>
            </section>

            <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-700/80">
              <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                5. Manpower &amp; Attendance
              </h3>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className={LABEL_CLASS}>
                    {isSub ? 'Manpower *' : 'Total Operator *'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={form.totalOperator ?? 0}
                    onChange={(e) => setField('totalOperator', numVal(e.target.value))}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Absent</label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={form.absent ?? 0}
                    onChange={(e) => setField('absent', numVal(e.target.value))}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Absent % (Auto)</label>
                  <div className={AUTO_BOX}>{preview.absentPct.toFixed(2)}%</div>
                </div>
              </div>
            </section>
          </div>

          {/* Section 6: Secondary Elements & Dynamic Spare Parts */}
          <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-700/80">
            <h3 className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              <Wrench className="h-3.5 w-3.5 text-amber-600" />
              6. Secondary Elements &amp; Spare Parts
            </h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
              <div>
                <label className={LABEL_CLASS}>Needle Broken</label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={form.needleBroken ?? 0}
                  onChange={(e) => setField('needleBroken', numVal(e.target.value))}
                  className={INPUT_CLASS}
                />
                <div className="mt-1 text-right font-mono text-[10px] text-slate-500">
                  {preview.needlePerKg} Kg/pc
                </div>
              </div>
              <div>
                <label className={LABEL_CLASS}>Set Chg Needle</label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={form.setChangeNeedle ?? 0}
                  onChange={(e) => setField('setChangeNeedle', numVal(e.target.value))}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>Sinker Broken</label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={form.sinkerBroken ?? 0}
                  onChange={(e) => setField('sinkerBroken', numVal(e.target.value))}
                  className={INPUT_CLASS}
                />
                <div className="mt-1 text-right font-mono text-[10px] text-slate-500">
                  {preview.sinkerPerKg} Kg/pc
                </div>
              </div>
              <div>
                <label className={LABEL_CLASS}>Set Chg Sinker</label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={form.setChangeSinker ?? 0}
                  onChange={(e) => setField('setChangeSinker', numVal(e.target.value))}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>Oil Consume (Ltr)</label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={form.oilConsumption ?? 0}
                  onChange={(e) => setField('oilConsumption', numVal(e.target.value))}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>Belt Broken (pcs)</label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={form.beltBroken ?? 0}
                  onChange={(e) => setField('beltBroken', numVal(e.target.value))}
                  className={INPUT_CLASS}
                />
              </div>
            </div>

            {/* Dynamic Multi-Row Other Spare Parts Editor */}
            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-800/40">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Other Spare Parts
                  </span>
                  <span className="ml-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    Serialized: {spareSerialized.name || 'None'} · Total QTY: {spareSerialized.qty}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSpareRows((prev) => [...prev, { name: '', qty: 1 }])}
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Part
                </button>
              </div>
              {spareRows.length === 0 ? (
                <p className="text-xs text-slate-400 dark:text-slate-500">
                  No additional spare parts logged. Click &ldquo;Add Part&rdquo; to record items.
                </p>
              ) : (
                <div className="space-y-2">
                  {spareRows.map((row, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        placeholder="Part name (e.g. Feeder Belt)"
                        value={row.name}
                        onChange={(e) =>
                          setSpareRows((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, name: e.target.value } : item
                            )
                          )
                        }
                        className={INPUT_CLASS + ' flex-1'}
                      />
                      <input
                        type="number"
                        min={0}
                        step="any"
                        placeholder="Qty"
                        value={row.qty}
                        onChange={(e) =>
                          setSpareRows((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, qty: numVal(e.target.value) } : item
                            )
                          )
                        }
                        className={INPUT_CLASS + ' w-24'}
                      />
                      <button
                        type="button"
                        onClick={() => setSpareRows((prev) => prev.filter((_, i) => i !== idx))}
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 dark:border-rose-900/50 dark:bg-slate-900 dark:text-rose-400"
                        aria-label="Remove spare part row"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Section 7: Remarks */}
          <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-700/80">
            <label className={LABEL_CLASS}>7. Remarks</label>
            <textarea
              rows={2}
              value={String(form.remarks ?? '')}
              onChange={(e) => setField('remarks', e.target.value)}
              placeholder="Optional notes, machine maintenance events, or shift observations..."
              className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </section>
        </div>

        {/* Sticky Footer */}
        <div className="shrink-0 border-t border-slate-200 bg-slate-50 px-5 py-3 dark:border-slate-700 dark:bg-slate-800/70">
          {errors.length > 0 && (
            <div className="mb-2.5 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="space-y-0.5">
                {errors.slice(0, 4).map((err, idx) => (
                  <div key={idx}>{err}</div>
                ))}
                {errors.length > 4 && (
                  <div className="font-medium">+{errors.length - 4} more validation issue(s).</div>
                )}
              </div>
            </div>
          )}
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : mode === 'edit' ? 'Save Changes' : 'Save Entry'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
