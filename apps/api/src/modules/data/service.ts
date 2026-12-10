import { Prisma } from '@prisma/client';
import { dataColumns, dataRequiredColumn, type DataDraftPreview, type DataEntity, type DataPreview } from '@purchasing-plus/shared';
import { dataUi } from '@purchasing-plus/shared/i18n/ar';

import { AppError } from '../../middleware/errors.js';
import type { Context } from '../access/endpoint.js';

import { attributes } from './attributes.js';
import { catalogItems } from './catalog-items.js';
import { catalogTree } from './catalog-tree.js';
import { makeWorkbook, type DataFile } from './files.js';
import { planHash, previewTokens, stalePreview } from './preview-token.js';
import * as repo from './repo.js';
import { Row, type Definition } from './schemas.js';
import { sites } from './sites.js';
import { suppliers } from './suppliers.js';
import { units } from './units.js';

const definitions: Record<DataEntity, Definition> = {
  units,
  sites,
  attributes,
  'catalog-tree': catalogTree,
  'catalog-items': catalogItems,
  suppliers,
};

export function template(entity: DataEntity, blank = false) {
  return makeWorkbook(
    entity,
    blank ? [] : [definitions[entity].example],
    blank ? 'template-blank' : 'template-example',
  );
}

export async function exportData(ctx: Context, entity: DataEntity) {
  return makeWorkbook(entity, await definitions[entity].exportRows(ctx));
}

function reportRowError(row: Row, definition: Definition, error: unknown) {
  if (
    error instanceof AppError &&
    (error.status === 422 || error.status === 409)
  ) {
    row.serviceError(
      error,
      definition.errorColumns?.[error.code] ?? definition.mainColumn,
    );
    return;
  }
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  ) {
    const target = JSON.stringify(error.meta ?? {});
    const column =
      target.includes('codePrefix')
        ? 'codePrefix'
        : definition.mainColumn;
    row.issue(
      column,
      'القيمة مستخدمة بالفعل.',
      'استخدم قيمة مختلفة أو حدّث السجل الموجود.',
    );
    return;
  }
  throw error;
}

function detailedPreview(file: DataFile, result: DataPreview): DataDraftPreview {
  const affected = new Set<number>();
  const errors = result.errors.map((issue, index) => {
    const source = file.errors[index] === issue ? file.errors[index] : undefined;
    const letter = file.columns.get(issue.column);
    const editable = issue.row > 2 && !!letter && source?.editable !== false;
    if (editable) affected.add(issue.row);
    return {
      ...issue,
      cell: source?.cell ?? (letter ? `${letter}${issue.row}` : undefined),
      editable,
    };
  });
  return {
    ...result,
    totalRows: file.rows.length,
    errors,
    repairRows: file.rows
      .filter(({ number, originalCells }) => affected.has(number) || originalCells)
      .map(({ number, cells, originalCells }) => ({ row: number, cells, originalCells })),
  };
}

export async function importData(
  ctx: Context,
  entity: DataEntity,
  file: DataFile,
  commit: boolean,
): Promise<DataPreview | DataDraftPreview> {
  const { tx } = ctx;
  const definition = definitions[entity];
  const tokens = file.draft && previewTokens(ctx, entity, file.fingerprint);
  const confirmed = commit ? tokens?.read(file.draft?.previewToken) : undefined;
  if (confirmed) {
    const saved = await repo.importReceipt(tx, ctx.viewer.userId, entity, confirmed.id);
    const counts = saved?.newValue;
    if (counts && typeof counts === 'object' && !Array.isArray(counts) &&
        typeof counts.create === 'number' && typeof counts.update === 'number')
      return { create: counts.create, update: counts.update, errors: [] };
    if (confirmed.expired) throw stalePreview();
  }
  const result: DataPreview = {
    create: 0,
    update: 0,
    errors: [...file.errors],
  };
  const invalidRows = new Set(file.errors.map(({ row }) => row));
  const plan: unknown[] = [];
  // Exercise the regular services against the same database constraints during preview.
  // Row savepoints let validation continue after a rejected row (including a SQL constraint).
  if (!commit) await repo.startPreview(tx);
  const prepare = await definition.prepare({
    ...ctx,
    audit: async () => undefined,
  });
  const required = dataColumns[entity].filter((key) => dataRequiredColumn(entity, key));
  for (const fileRow of file.rows) {
    const row = new Row(fileRow, result.errors);
    const before = result.errors.length;
    for (const column of required) row.require(column);
    let change;
    try {
      change = await prepare(row);
    } catch (error) {
      reportRowError(row, definition, error);
    }
    if (
      !change ||
      before !== result.errors.length ||
      invalidRows.has(row.number)
    )
      continue;
    await repo.startRow(tx);
    try {
      await change.run();
      row.recordClaims();
      if (tokens) plan.push([row.number, change.kind, change.identity]);
      result[change.kind]++;
    } catch (error) {
      await repo.rewindRow(tx);
      reportRowError(row, definition, error);
    }
    await repo.finishRow(tx);
  }
  const detailed = file.draft ? detailedPreview(file, result) : undefined;
  if (detailed) detailed.errors.sort((a, b) => a.row - b.row);
  result.errors = result.errors
    .map(({ row, column, message, fix }) => ({ row, column, message, fix }))
    .sort((a, b) => a.row - b.row);
  if (!commit) await repo.rewindPreview(tx);
  else if (result.errors.length)
    throw new AppError(
      422,
      'DATA_IMPORT_INVALID',
      dataUi.commitInvalid,
      dataUi.recheck,
      detailed,
    );
  else if (confirmed && confirmed.plan !== planHash(plan)) throw stalePreview();
  else if (result.create || result.update)
    await ctx.audit('data.import', entity, null, null, {
      create: result.create,
      update: result.update,
      ...(confirmed && { importId: confirmed.id }),
    });
  if (detailed && !commit) {
    if (!detailed.errors.length && plan.length)
      detailed.previewToken = tokens?.issue(planHash(plan));
    return detailed;
  }
  return result;
}
