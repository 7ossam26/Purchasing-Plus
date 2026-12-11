import { randomUUID } from 'node:crypto';

import {
  cairoToday,
  siteCostImageLimit,
  type SiteCostInput,
} from '@purchasing-plus/shared';
import { cashUi, costUi } from '@purchasing-plus/shared/i18n/ar';
import { sumAmounts } from '@purchasing-plus/shared/lifecycle';

import type { StorageDriver } from '../../lib/storage.js';
import {
  allowed,
  assertSiteInScope,
  missing,
} from '../../middleware/access.js';
import { AppError } from '../../middleware/errors.js';
import type { Context } from '../access/endpoint.js';
import { findPerson } from '../cash/repo.js';
import { recordMovement } from '../cash/service.js';
import type { variants } from '../catalog-images/pipeline.js';
import { committedTotal } from '../reports/purchasing-repo.js';
import { fromScope } from '../reports/repo.js';

import * as repo from './repo.js';

const copy = costUi.errors;
const refuse = (code: string, message: string, fix?: string) =>
  new AppError(409, code, message, fix);

/** Accounting and the person whose عهدة paid can attach invoice photos. */
function canAddImage(ctx: Context, row: repo.CostRow) {
  return (
    row.images.length < siteCostImageLimit &&
    !row.movement.reversedBy &&
    (row.movement.fromCustodianId === ctx.viewer.userId ||
      allowed(ctx.viewer, 'siteCosts.record'))
  );
}
async function toDto(ctx: Context, row: repo.CostRow) {
  const storage: StorageDriver = ctx.req.app.locals.storage;
  const { movement } = row;
  const payer = movement.fromCustodian
    ? { kind: 'custody' as const, ...movement.fromCustodian }
    : { kind: 'treasury' as const, ...movement.fromTreasury! };
  return {
    id: row.id,
    movementId: movement.id,
    site: row.site,
    type: row.type,
    description: row.description,
    spentOn: row.spentOn.toISOString().slice(0, 10),
    recordedAt: movement.createdAt,
    recordedBy: movement.actorName,
    amount: movement.amount.toFixed(2),
    payer,
    items: row.items.map((item) => ({
      lineNo: item.lineNo,
      catalogItemId: item.catalogItemId,
      name: item.name,
      unitName: item.unitName,
      quantity: item.quantity.toFixed(2),
      lineTotal: item.lineTotal.toFixed(2),
    })),
    images: await Promise.all(
      row.images.map(async ({ id, width, height, thumbKey, displayKey }) => ({
        id,
        width,
        height,
        thumbUrl: await storage.url(thumbKey),
        displayUrl: await storage.url(displayKey),
      })),
    ),
    reversedById: movement.reversedBy?.id ?? null,
    canReverse:
      allowed(ctx.viewer, 'treasuries.reverse') && !movement.reversedBy,
    canAddImage: canAddImage(ctx, row),
  };
}

async function createCost(
  ctx: Context,
  input: SiteCostInput,
  payer: repo.Payer,
) {
  const { tx } = ctx;
  assertSiteInScope(ctx.viewer, input.siteId);
  let items: Awaited<ReturnType<typeof repo.catalogItems>> = [];
  const movement = await recordMovement(
    ctx,
    input.requestKey,
    {
      type: 'SITE_COST',
      amount: input.amount,
      note: input.description,
      ...(payer.kind === 'custody'
        ? { fromCustodianId: payer.id }
        : { fromTreasuryId: payer.id }),
    },
    async () => {
      if (input.spentOn > cairoToday(ctx.now))
        throw new AppError(422, 'FUTURE_DATE', copy.future, copy.futureFix);
      if (!(await repo.findSite(tx, input.siteId)).isActive)
        throw refuse('SITE_INACTIVE', copy.stoppedSite, copy.stoppedSiteFix);
      if (
        input.typeId !== null &&
        !(await repo.findType(tx, input.typeId)).isActive
      )
        throw refuse('TYPE_INACTIVE', copy.stoppedType, copy.stoppedTypeFix);
      items = await repo.catalogItems(
        tx,
        input.items.map(({ catalogItemId }) => catalogItemId),
      );
      if (items.length !== input.items.length)
        throw refuse('ITEM_INACTIVE', copy.stoppedItem, copy.stoppedItemFix);
    },
  );
  const earlier = await repo.costOfMovement(tx, movement.id);
  if (earlier) {
    if (
      earlier.siteId !== input.siteId ||
      earlier.typeId !== input.typeId ||
      earlier.description !== input.description
    )
      throw refuse(
        'REQUEST_KEY_REUSED',
        cashUi.errors.keyReused,
        cashUi.errors.keyReusedFix,
      );
    return toDto(ctx, earlier);
  }
  const byId = new Map(items.map((item) => [item.id, item]));
  const row = await repo.createCost(tx, {
    movementId: movement.id,
    siteId: input.siteId,
    typeId: input.typeId,
    description: input.description,
    spentOn: new Date(input.spentOn),
    items: input.items.map((item, index) => ({
      ...item,
      lineNo: index + 1,
      name: byId.get(item.catalogItemId)!.name,
      unitName: byId.get(item.catalogItemId)!.unit.name,
    })),
  });
  const result = await toDto(ctx, row);
  // A new cost has no photos yet, so no signed URL reaches the audit log.
  await ctx.audit('siteCost.create', 'SiteCost', row.id, null, result);
  return result;
}
export const buyDirectly = (ctx: Context, input: SiteCostInput) =>
  createCost(ctx, input, { kind: 'custody', id: ctx.viewer.userId });
export async function recordCost(
  ctx: Context,
  { payer, ...input }: SiteCostInput & { payer: repo.Payer },
) {
  if (payer.kind === 'custody') await findPerson(ctx.tx, payer.id);
  return createCost(ctx, input, payer);
}

export const options = ({ tx, viewer }: Context) => repo.options(tx, viewer);
async function costPage(
  ctx: Context,
  filters: Parameters<typeof repo.listCosts>[1],
) {
  const result = await repo.listCosts(ctx.tx, filters);
  return {
    ...result,
    items: await Promise.all(result.items.map((row) => toDto(ctx, row))),
  };
}
/** Everything paid from the viewer's own عهدة, whoever recorded it. */
export const ownCosts = (
  ctx: Context,
  page: { page: number; pageSize: number },
) =>
  costPage(ctx, { ...page, payer: { kind: 'custody', id: ctx.viewer.userId } });
export function siteCosts(
  ctx: Context,
  siteId: number,
  filters: Omit<Parameters<typeof repo.listCosts>[1], 'siteId'>,
) {
  assertSiteInScope(ctx.viewer, siteId);
  return costPage(ctx, { ...filters, siteId });
}
export const listSites = (
  { tx, viewer }: Context,
  filters: Parameters<typeof repo.siteTotals>[2],
) => repo.siteTotals(tx, viewer, filters);

export async function siteSummary(
  ctx: Context,
  siteId: number,
  period: repo.Period,
) {
  assertSiteInScope(ctx.viewer, siteId);
  const site = await repo.findSite(ctx.tx, siteId);
  const totals = await repo.costTotals(ctx.tx, siteId, period);
  return {
    site,
    ...totals,
    total: sumAmounts(totals.byPayer.map(({ amount }) => amount)),
    // Priced requests have no invoices yet, so they stay beside the total and never inside it.
    orders:
      allowed(ctx.viewer, 'requests.view') &&
      allowed(ctx.viewer, 'requests.viewPrices')
        ? await committedTotal(
            fromScope(ctx.tx, ctx.viewer, { siteId }),
            period,
          )
        : null,
  };
}

export async function addImage(
  ctx: Context,
  id: number,
  image: Awaited<ReturnType<typeof variants>>,
) {
  const cost = await repo.findCost(ctx.tx, id);
  if (cost.movement.fromCustodianId !== ctx.viewer.userId) {
    if (!allowed(ctx.viewer, 'siteCosts.record')) throw missing();
    assertSiteInScope(ctx.viewer, cost.siteId);
  }
  if (!canAddImage(ctx, cost)) throw refuse('IMAGE_LIMIT', copy.photoLimit);
  const storage: StorageDriver = ctx.req.app.locals.storage;
  const prefix = `site-costs/${id}/${randomUUID()}`;
  const thumbKey = prefix + '-thumb.webp';
  const displayKey = prefix + '-display.webp';
  for (const [key, bytes] of [
    [thumbKey, image.thumb],
    [displayKey, image.display],
  ] as const) {
    ctx.onRollback(() => storage.delete(key));
    await storage.put(key, bytes, 'image/webp');
  }
  const row = await repo.addImage(ctx.tx, {
    costId: id,
    thumbKey,
    displayKey,
    width: image.width,
    height: image.height,
  });
  await ctx.audit('siteCost.image', 'SiteCost', id, null, { imageId: row.id });
  return toDto(ctx, await repo.findCost(ctx.tx, id));
}

export const { listTypes, findType } = repo;
export async function addType(ctx: Context, name: string) {
  const row = await repo.createType(ctx.tx, name);
  await ctx.audit('expenseType.create', 'ExpenseType', row.id, null, row);
  return row;
}
export async function editType(
  ctx: Context,
  id: number,
  input: { name?: string; isActive?: boolean },
) {
  const before = await repo.findType(ctx.tx, id);
  const after = await repo.updateType(ctx.tx, id, input);
  await ctx.audit('expenseType.update', 'ExpenseType', id, before, after);
  return after;
}
export async function removeType(ctx: Context, id: number) {
  if (await repo.typeUsage(ctx.tx, id))
    throw refuse('TYPE_IN_USE', copy.typeInUse, copy.typeInUseFix);
  const before = await repo.deleteType(ctx.tx, id);
  await ctx.audit('expenseType.delete', 'ExpenseType', id, before);
  return { id };
}
