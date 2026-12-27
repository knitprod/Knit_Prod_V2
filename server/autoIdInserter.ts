import crypto from 'node:crypto';
import type { ErpTableName } from '../shared/constants.ts';
import { supabaseManager } from './supabaseManager.ts';

function isMissingIdError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  if (err.code === '23502' && /["']?id["']?/i.test(err.message ?? '')) return true;
  return /null value in column ["']?id["']?/i.test(err.message ?? '');
}

function isInvalidIntIdError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  if (err.code === '22P02' && /int|bigint|smallint/i.test(err.message ?? '')) return true;
  return /invalid input syntax for type (bigint|integer|smallint)/i.test(err.message ?? '');
}

type AutoIdKind = 'none' | 'uuid' | 'int';

export async function createTableAutoIdInserter(
  client: NonNullable<ReturnType<typeof supabaseManager.getClient>>,
  table: ErpTableName
) {
  const spec = await supabaseManager.inspectIdColumn(table);
  let nextIntId = Math.max(1, spec.maxIntId + 1);
  let mode: AutoIdKind =
    spec.exists && !spec.hasDefault && (spec.kind === 'uuid' || spec.kind === 'text')
      ? 'uuid'
      : 'none';

  const attachIds = (rows: Array<Record<string, unknown>>, kind: AutoIdKind) => {
    if (kind === 'none') return rows.map((r) => ({ ...r }));
    if (kind === 'uuid') return rows.map((r) => ({ ...r, id: r.id ?? crypto.randomUUID() }));
    const start = nextIntId;
    nextIntId += rows.length;
    return rows.map((r, idx) => ({ ...r, id: r.id ?? start + idx }));
  };

  async function insertBatch(
    rows: Array<Record<string, unknown>>
  ): Promise<{ error: { code?: string; message: string } | null }> {
    const firstTry = await client.from(table).insert(attachIds(rows, mode));
    if (!firstTry.error) return { error: null };

    if (isMissingIdError(firstTry.error)) {
      const retryKind: AutoIdKind = spec.kind === 'int' ? 'int' : 'uuid';
      mode = retryKind;
      const secondTry = await client.from(table).insert(attachIds(rows, retryKind));
      if (!secondTry.error) return { error: null };

      if (retryKind === 'uuid' && isInvalidIntIdError(secondTry.error)) {
        mode = 'int';
        const thirdTry = await client.from(table).insert(attachIds(rows, 'int'));
        return { error: thirdTry.error };
      }
      return { error: secondTry.error };
    }

    return { error: firstTry.error };
  }

  return { insertBatch };
}
