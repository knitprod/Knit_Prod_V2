import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import * as XLSX from 'xlsx';
import { TABLE_PROJECTIONS, type ErpTableName } from '../../shared/constants.ts';
import { TableNameSchema } from '../../shared/schemas.ts';
import type { ExcelImportJob } from '../../shared/types.ts';
import { expandBuyerScope, expandUnitScope, hasTabAccess, requireAuth } from '../authMiddleware.ts';
import { createTableAutoIdInserter } from '../autoIdInserter.ts';
import { uploadLimiter } from '../security.ts';
import { supabaseManager, writeAuditLog } from '../supabaseManager.ts';

export const excelRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ok = /\.(xlsx|xls|csv)$/i.test(file.originalname);
    if (ok) cb(null, true);
    else cb(new Error('Only .xlsx, .xls, or .csv files are allowed.'));
  },
});

const importJobs = new Map<string, ExcelImportJob>();
const ALLOWED_IMPORT_TABLES = new Set<ErpTableName>([
  'production_ledger',
  'yarn_allocations',
  'order_plans',
  'knitting_orders',
  'textile_close_pmc',
  'grey_stock_summary',
  'grey_yarn_stock',
  'factory_units',
  'buyers',
]);

const TABLE_NATURAL_KEYS: Partial<Record<ErpTableName, string[]>> = {
  production_ledger: ['date', 'floor'],
  order_plans: ['ewo', 'color', 'plan_month'],
  yarn_allocations: ['order_number', 'fabrics_type', 'lot_no'],
  knitting_orders: ['order_no'],
  textile_close_pmc: ['order_no', 'color', 'fab_type', 'fgsm', 'f_width'],
  grey_stock_summary: ['order_no', 'colour', 'fab_type', 'fab_style'],
  grey_yarn_stock: ['order_no', 'physical_yarn_count', 'physical_yarn_lot', 'spinner'],
  factory_units: ['unit_name'],
  buyers: ['buyer_name'],
};

function normKeyVal(v: unknown): string {
  return String(v ?? '').trim().toLowerCase();
}

function buildNaturalKey(row: Record<string, unknown>, keyCols: string[]): string {
  const parts = keyCols.map((c) => normKeyVal(row[c]));
  return parts.some((p) => p.length > 0) ? parts.join('|') : '';
}

function sanitizeHeaderKey(k: unknown): string {
  return String(k ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

excelRouter.post(
  '/excel/import/:table',
  requireAuth,
  uploadLimiter,
  upload.single('file'),
  async (req, res) => {
    const user = req.sessionUser!;
    if (user.role === 'viewer') {
      res.status(403).json({ error: 'Import permission denied.' });
      return;
    }
    const tableCheck = TableNameSchema.safeParse(req.params.table);
    if (!tableCheck.success || !ALLOWED_IMPORT_TABLES.has(tableCheck.data)) {
      res.status(400).json({ error: 'Excel import is not enabled for this table.' });
      return;
    }
    const table = tableCheck.data;
    if (!hasTabAccess(user, table)) {
      res.status(403).json({ error: 'Module access denied.' });
      return;
    }

    const rawMode = String(req.body?.mode ?? req.query.mode ?? 'merge').trim().toLowerCase();
    const mode: 'merge' | 'replace' = rawMode === 'replace' ? 'replace' : 'merge';
    if (mode === 'replace' && user.role !== 'admin') {
      res.status(403).json({ error: 'Only Administrators can replace an entire dataset.' });
      return;
    }

    if (!req.file) {
      res.status(400).json({ error: 'Please attach an Excel or CSV file.' });
      return;
    }
    const client = supabaseManager.getClient();
    if (!client) {
      res.status(503).json({ error: 'Database is not connected.' });
      return;
    }

    const requestedSheet =
      typeof req.body?.sheetName === 'string' ? req.body.sheetName.trim() : '';

    const job: ExcelImportJob = {
      jobId: crypto.randomUUID(),
      table,
      fileName: req.file.originalname,
      mode,
      status: 'parsing',
      totalRows: 0,
      processedRows: 0,
      insertedRows: 0,
      updatedRows: 0,
      replacedRows: 0,
      failedRows: 0,
      progressPct: 5,
      startedAt: new Date().toISOString(),
    };
    importJobs.set(job.jobId, job);

    res.status(202).json({ job });

    const buffer = req.file.buffer;
    void (async () => {
      try {
        const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: false });
        const sheetName =
          requestedSheet && workbook.SheetNames.includes(requestedSheet)
            ? requestedSheet
            : workbook.SheetNames[0];
        if (!sheetName) throw new Error('Workbook contains no sheets.');

        const ws = workbook.Sheets[sheetName];
        const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
          header: 1,
          defval: '',
          blankrows: true,
        });

        const baseAllowed = TABLE_PROJECTIONS[table].filter((c) => c !== 'id');
        const discovered = await supabaseManager.discoverExistingColumns(table, [
          ...baseAllowed,
          'updated_at',
        ]);
        const allowedCols = new Set(discovered.filter((c) => c !== 'id'));
        const hasUpdatedAt = allowedCols.has('updated_at');

        // Auto-detect header row across top 15 rows
        let headerRowIdx = 0;
        let bestMatches = -1;
        for (let r = 0; r < Math.min(15, matrix.length); r++) {
          const cells = matrix[r] ?? [];
          let matches = 0;
          for (const c of cells) {
            const k = sanitizeHeaderKey(c);
            if (k && allowedCols.has(k)) matches++;
          }
          if (matches > bestMatches) {
            bestMatches = matches;
            headerRowIdx = r;
          }
        }

        const headerCells = (matrix[headerRowIdx] ?? []).map((h) => sanitizeHeaderKey(h));
        const normalizedRows: Array<Record<string, unknown>> = [];
        for (let r = headerRowIdx + 1; r < matrix.length; r++) {
          const cells = matrix[r] ?? [];
          const out: Record<string, unknown> = {};
          let hasAnyValue = false;
          for (let c = 0; c < headerCells.length; c++) {
            const colKey = headerCells[c];
            if (!colKey || !allowedCols.has(colKey)) continue;
            const rawVal = cells[c];
            if (rawVal === null || rawVal === undefined || String(rawVal).trim() === '') continue;
            out[colKey] = typeof rawVal === 'string' ? rawVal.trim() : rawVal;
            hasAnyValue = true;
          }
          if (!hasAnyValue) continue;
          if (hasUpdatedAt) out.updated_at = new Date().toISOString();
          normalizedRows.push(out);
        }

        if (normalizedRows.length === 0) {
          throw new Error('No valid matching rows found in the selected worksheet.');
        }
        if (normalizedRows.length > 25000) {
          throw new Error('Maximum 25,000 rows per upload batch.');
        }

        job.totalRows = normalizedRows.length;
        job.status = 'importing';
        job.progressPct = 15;

        const hasIdCol = (await supabaseManager.discoverExistingColumns(table, ['id'])).includes('id');
        const inserter = await createTableAutoIdInserter(client, table);

        if (mode === 'replace') {
          const oldIds: string[] = [];
          if (hasIdCol) {
            let offset = 0;
            const PAGE = 1000;
            while (offset < 50_000) {
              const { data, error } = await client
                .from(table)
                .select('id')
                .order('id', { ascending: true })
                .range(offset, offset + PAGE - 1);
              if (error) throw new Error(`Failed reading existing rows: ${error.message}`);
              const chunk = (data ?? []) as unknown as Array<Record<string, unknown>>;
              if (chunk.length === 0) break;
              for (const item of chunk) {
                if (item.id !== undefined && item.id !== null) oldIds.push(String(item.id));
              }
              offset += chunk.length;
              if (chunk.length < PAGE) break;
            }
          }

          const CHUNK = 200;
          for (let i = 0; i < normalizedRows.length; i += CHUNK) {
            const chunk = normalizedRows.slice(i, i + CHUNK);
            const { error } = await inserter.insertBatch(chunk);
            if (error) {
              throw new Error(
                `Insert failed at batch ${Math.floor(i / CHUNK) + 1}: ${error.message}`
              );
            }
            job.insertedRows = (job.insertedRows ?? 0) + chunk.length;
            job.processedRows += chunk.length;
            job.progressPct = Math.min(90, 15 + Math.round(((i + chunk.length) / normalizedRows.length) * 75));
          }

          if (hasIdCol && oldIds.length > 0) {
            const DEL_CHUNK = 100;
            for (let i = 0; i < oldIds.length; i += DEL_CHUNK) {
              const delSlice = oldIds.slice(i, i + DEL_CHUNK);
              const { error: delErr } = await client.from(table).delete().in('id', delSlice);
              if (delErr) {
                throw new Error(`Inserted new rows, but failed clearing old rows: ${delErr.message}`);
              }
            }
            job.replacedRows = oldIds.length;
          }
        } else {
          // Real Merge Data: upsert matching natural keys when available
          const configuredKeys = TABLE_NATURAL_KEYS[table] ?? [];
          const activeKeys = configuredKeys.filter((k) => allowedCols.has(k));

          const existingQueues = new Map<string, string[]>();
          if (hasIdCol && activeKeys.length > 0) {
            let offset = 0;
            const PAGE = 1000;
            while (offset < 50_000) {
              const { data, error } = await client
                .from(table)
                .select(['id', ...activeKeys].join(', '))
                .order('id', { ascending: true })
                .range(offset, offset + PAGE - 1);
              if (error) break;
              const chunk = (data ?? []) as unknown as Array<Record<string, unknown>>;
              if (chunk.length === 0) break;
              for (const item of chunk) {
                if (item.id === undefined || item.id === null) continue;
                const k = buildNaturalKey(item, activeKeys);
                if (!k) continue;
                const q = existingQueues.get(k);
                if (q) q.push(String(item.id));
                else existingQueues.set(k, [String(item.id)]);
              }
              offset += chunk.length;
              if (chunk.length < PAGE) break;
            }
          }

          const toUpdate: Array<{ id: string; payload: Record<string, unknown> }> = [];
          const toInsert: Array<Record<string, unknown>> = [];

          for (const row of normalizedRows) {
            const k = activeKeys.length > 0 ? buildNaturalKey(row, activeKeys) : '';
            const queue = k ? existingQueues.get(k) : undefined;
            const matchId = queue && queue.length > 0 ? queue.shift() : undefined;
            if (matchId) toUpdate.push({ id: matchId, payload: row });
            else toInsert.push(row);
          }

          const totalOps = Math.max(1, toUpdate.length + toInsert.length);
          let completedOps = 0;

          const UPD_BATCH = 10;
          for (let i = 0; i < toUpdate.length; i += UPD_BATCH) {
            const batch = toUpdate.slice(i, i + UPD_BATCH);
            const results = await Promise.all(
              batch.map((u) => client.from(table).update(u.payload).eq('id', u.id))
            );
            for (const r of results) {
              if (r.error) {
                job.failedRows += 1;
                if (!job.error) job.error = r.error.message;
              } else {
                job.updatedRows = (job.updatedRows ?? 0) + 1;
                job.processedRows += 1;
              }
              completedOps += 1;
            }
            job.progressPct = Math.min(96, 15 + Math.round((completedOps / totalOps) * 80));
          }

          const CHUNK = 200;
          for (let i = 0; i < toInsert.length; i += CHUNK) {
            const chunk = toInsert.slice(i, i + CHUNK);
            const { error } = await inserter.insertBatch(chunk);
            if (error) {
              job.failedRows += chunk.length;
              if (!job.error) job.error = error.message;
            } else {
              job.insertedRows = (job.insertedRows ?? 0) + chunk.length;
              job.processedRows += chunk.length;
            }
            completedOps += chunk.length;
            job.progressPct = Math.min(98, 15 + Math.round((completedOps / totalOps) * 80));
          }
        }

        job.status =
          job.failedRows === job.totalRows && job.totalRows > 0 ? 'failed' : 'completed';
        job.progressPct = 100;
        job.finishedAt = new Date().toISOString();
        supabaseManager.bumpTableVersion(table);

        await writeAuditLog({
          actorUid: user.uid,
          action: `${table}.excel_import_${mode}`,
          entity: table,
          details: {
            mode,
            fileName: job.fileName,
            insertedRows: job.insertedRows ?? 0,
            updatedRows: job.updatedRows ?? 0,
            replacedRows: job.replacedRows ?? 0,
            failedRows: job.failedRows,
          },
        });
      } catch (err) {
        job.status = 'failed';
        job.error = err instanceof Error ? err.message : 'Excel parsing failed.';
        job.finishedAt = new Date().toISOString();
      }
    })();
  }
);

excelRouter.get('/excel/jobs/:jobId', requireAuth, (req, res) => {
  const job = importJobs.get(req.params.jobId);
  if (!job) {
    res.status(404).json({ error: 'Import job not found.' });
    return;
  }
  res.json({ job });
});

excelRouter.get('/excel/export/:table', requireAuth, async (req, res) => {
  const user = req.sessionUser!;
  const tableCheck = TableNameSchema.safeParse(req.params.table);
  if (!tableCheck.success) {
    res.status(404).json({ error: 'Unknown table resource.' });
    return;
  }
  const table = tableCheck.data;
  if (table === 'users' || table === 'activity_logs') {
    if (user.role !== 'admin') {
      res.status(403).json({ error: 'Administrator access required.' });
      return;
    }
  } else if (!hasTabAccess(user, table)) {
    res.status(403).json({ error: 'Permission denied.' });
    return;
  }

  const client = supabaseManager.getClient();
  if (!client) {
    res.status(503).json({ error: 'Database is not connected.' });
    return;
  }

  const cols = TABLE_PROJECTIONS[table];
  let query = client.from(table).select(cols.join(', ')).limit(10000);
  const floorScope = expandUnitScope(user.assignedUnits);
  const buyerScope = expandBuyerScope(user.assignedBuyers);
  if (floorScope) {
    if (cols.includes('floor')) query = query.in('floor', floorScope);
    else if (cols.includes('owner_unit')) query = query.in('owner_unit', floorScope);
    else if (cols.includes('unit')) query = query.in('unit', floorScope);
  }
  if (buyerScope) {
    if (cols.includes('buyer_name')) query = query.in('buyer_name', buyerScope);
    else if (cols.includes('buyer')) query = query.in('buyer', buyerScope);
  }

  const { data, error } = await query;
  if (error) {
    res.status(500).json({ error: 'Failed to export records.' });
    return;
  }

  const ws = XLSX.utils.json_to_sheet((data ?? []) as unknown as Record<string, unknown>[]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, table.slice(0, 31));
  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

  await writeAuditLog({
    actorUid: user.uid,
    action: `${table}.excel_export`,
    entity: table,
    details: { rowCount: data?.length ?? 0 },
  });

  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  res.setHeader('Content-Disposition', `attachment; filename="${table}-export.xlsx"`);
  res.send(buffer);
});
