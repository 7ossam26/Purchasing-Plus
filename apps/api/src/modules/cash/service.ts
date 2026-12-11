import {
  absoluteAmount,
  amountSign,
  formatMoney,
  subtractAmounts,
  type createTreasury,
  type handOverCustody,
  type MoveTreasuryCash,
  type settleCustody,
} from '@purchasing-plus/shared';
import { ar, cashUi } from '@purchasing-plus/shared/i18n/ar';
import { sumAmounts } from '@purchasing-plus/shared/lifecycle';

import { allowed, missing } from '../../middleware/access.js';
import { AppError } from '../../middleware/errors.js';
import type { Context } from '../access/endpoint.js';
import { actorById } from '../access/repo.js';

import * as repo from './repo.js';

const copy = cashUi.errors;
const refuse = (code: string, message: string, fix?: string) =>
  new AppError(409, code, message, fix);

function toMovementDto(row: repo.MovementRow, canReverse: boolean) {
  const side = (
    treasury: { id: number; name: string } | null,
    custodian: { id: number; name: string } | null,
  ) =>
    treasury
      ? { kind: 'treasury' as const, ...treasury }
      : custodian
        ? { kind: 'custody' as const, ...custodian }
        : null;
  return {
    id: row.id,
    at: row.createdAt,
    type: row.type,
    amount: row.amount.toFixed(2),
    note: row.note,
    actorName: row.actorName,
    from: side(row.fromTreasury, row.fromCustodian),
    to: side(row.toTreasury, row.toCustodian),
    siteCost: row.siteCost && {
      siteName: row.siteCost.site.name,
      typeName: row.siteCost.type?.name ?? null,
    },
    reversesId: row.reversesId,
    reversedById: row.reversedBy?.id ?? null,
    canReverse: canReverse && row.type !== 'REVERSAL' && !row.reversedBy,
  };
}
const dto = (ctx: Context, row: repo.MovementRow) =>
  toMovementDto(row, allowed(ctx.viewer, 'treasuries.reverse'));

const sameMovement = (row: repo.MovementRow, draft: repo.MovementDraft) =>
  row.type === draft.type &&
  row.amount.equals(draft.amount) &&
  row.fromTreasuryId === (draft.fromTreasuryId ?? null) &&
  row.toTreasuryId === (draft.toTreasuryId ?? null) &&
  row.fromCustodianId === (draft.fromCustodianId ?? null) &&
  row.toCustodianId === (draft.toCustodianId ?? null) &&
  row.reversesId === (draft.reversesId ?? null);

/**
 * The only way money moves. `endpoint` holds the exclusive access lock for the whole write, so the
 * balance read here can't change before the row is inserted. A repeated key returns the first row
 * before any state check, because that first row may itself have changed the state.
 */
export async function recordMovement(
  ctx: Context,
  requestKey: string,
  draft: repo.MovementDraft,
  check?: () => Promise<void>,
) {
  const { tx } = ctx;
  const earlier = await repo.movementByKey(tx, requestKey);
  if (earlier) {
    if (earlier.actorId !== ctx.viewer.userId || !sameMovement(earlier, draft))
      throw refuse('REQUEST_KEY_REUSED', copy.keyReused, copy.keyReusedFix);
    return dto(ctx, earlier);
  }
  await check?.();
  for (const id of [draft.fromTreasuryId, draft.toTreasuryId])
    if (id !== undefined && !(await repo.findTreasury(tx, id)).isActive)
      throw refuse(
        'TREASURY_INACTIVE',
        copy.stoppedTreasury,
        copy.stoppedTreasuryFix,
      );
  if (draft.fromTreasuryId !== undefined) {
    const balance = await repo.balanceOf(tx, {
      treasuryId: draft.fromTreasuryId,
    });
    if (amountSign(subtractAmounts(balance, draft.amount)) < 0)
      throw refuse(
        'INSUFFICIENT_TREASURY',
        copy.insufficient,
        copy.insufficientFix(formatMoney(balance)),
      );
  }
  const actor = await actorById(tx, ctx.viewer.userId);
  const row = await repo.createMovement(tx, {
    ...draft,
    requestKey,
    createdAt: ctx.now,
    actorId: actor.id,
    actorName: actor.isSuperadmin ? ar.auth.support : actor.name,
  });
  const result = dto(ctx, row);
  await ctx.audit(
    'cash.' + draft.type.toLowerCase(),
    'CashMovement',
    row.id,
    null,
    result,
  );
  return result;
}

export async function listTreasuries({ tx }: Context) {
  const items = await repo.listTreasuries(tx);
  return { items, total: sumAmounts(items.map(({ balance }) => balance)) };
}
async function treasuryDto(ctx: Context, id: number) {
  return {
    ...(await repo.findTreasury(ctx.tx, id)),
    balance: await repo.balanceOf(ctx.tx, { treasuryId: id }),
  };
}
export const getTreasury = treasuryDto;
export async function addTreasury(
  ctx: Context,
  { name, openingBalance, requestKey }: ReturnType<typeof createTreasury.parse>,
) {
  const row = await repo.createTreasury(ctx.tx, name);
  await ctx.audit('treasury.create', 'Treasury', row.id, null, row);
  if (amountSign(openingBalance) > 0)
    await recordMovement(ctx, requestKey, {
      type: 'OPENING',
      amount: openingBalance,
      toTreasuryId: row.id,
      note: '',
    });
  return treasuryDto(ctx, row.id);
}
export async function editTreasury(
  ctx: Context,
  id: number,
  input: { name?: string; isActive?: boolean },
) {
  const before = await treasuryDto(ctx, id);
  if (input.isActive === false && amountSign(before.balance) !== 0)
    throw refuse('TREASURY_NOT_EMPTY', copy.notEmpty, copy.notEmptyFix);
  const after = await repo.updateTreasury(ctx.tx, id, input);
  await ctx.audit('treasury.update', 'Treasury', id, before, after);
  return { ...after, balance: before.balance };
}
export function moveCash(
  ctx: Context,
  { treasuryId, requestKey, ...input }: MoveTreasuryCash,
) {
  const { type, amount, note } = input;
  return recordMovement(ctx, requestKey, {
    type,
    amount,
    note,
    ...(type === 'DEPOSIT'
      ? { toTreasuryId: treasuryId }
      : { fromTreasuryId: treasuryId }),
    ...(input.type === 'TRANSFER' ? { toTreasuryId: input.toTreasuryId } : {}),
  });
}
export async function reverseMovement(
  ctx: Context,
  id: number,
  { reason, requestKey }: { reason: string; requestKey: string },
) {
  const original = await repo.findMovement(ctx.tx, id);
  return recordMovement(
    ctx,
    requestKey,
    {
      type: 'REVERSAL',
      amount: original.amount.toFixed(2),
      fromTreasuryId: original.toTreasuryId ?? undefined,
      toTreasuryId: original.fromTreasuryId ?? undefined,
      fromCustodianId: original.toCustodianId ?? undefined,
      toCustodianId: original.fromCustodianId ?? undefined,
      reversesId: id,
      note: reason,
    },
    async () => {
      if (original.type === 'REVERSAL')
        throw refuse(
          'REVERSAL_OF_REVERSAL',
          copy.reversalOfReversal,
          copy.reversalFix,
        );
      if (original.reversedBy)
        throw refuse(
          'ALREADY_REVERSED',
          copy.alreadyReversed,
          copy.reversalFix,
        );
    },
  );
}
export async function movements(
  ctx: Context,
  account: repo.Account,
  { page, pageSize }: { page: number; pageSize: number },
) {
  const result = await repo.listMovements(ctx.tx, account, page, pageSize);
  return { ...result, items: result.items.map((row) => dto(ctx, row)) };
}
export async function treasuryMovements(
  ctx: Context,
  treasuryId: number,
  page: { page: number; pageSize: number },
) {
  await repo.findTreasury(ctx.tx, treasuryId);
  return movements(ctx, { treasuryId }, page);
}

export async function listCustodies(
  { tx }: Context,
  filters: { search?: string; page: number; pageSize: number },
) {
  return {
    ...(await repo.listCustodies(tx, filters)),
    ...(await repo.custodyTotals(tx)),
  };
}
export const listPeople = (
  { tx }: Context,
  filters: Parameters<typeof repo.listPeople>[1],
) => repo.listPeople(tx, filters);

/** A person always sees their own عهدة. Anyone else's needs `custodies.viewAll` and reads as missing. */
function assertCustodyVisible({ viewer }: Context, userId: number) {
  if (userId !== viewer.userId && !allowed(viewer, 'custodies.viewAll'))
    throw missing();
}
export async function getCustody(ctx: Context, userId: number) {
  assertCustodyVisible(ctx, userId);
  const person =
    userId === ctx.viewer.userId
      ? await actorById(ctx.tx, userId).then(({ id, name }) => ({
          id,
          name,
          isActive: true,
        }))
      : await repo.findPerson(ctx.tx, userId);
  return {
    person,
    balance: await repo.balanceOf(ctx.tx, { custodianId: userId }),
  };
}
export function custodyMovements(
  ctx: Context,
  userId: number,
  page: { page: number; pageSize: number },
) {
  assertCustodyVisible(ctx, userId);
  return movements(ctx, { custodianId: userId }, page);
}
export function handOver(
  ctx: Context,
  userId: number,
  {
    treasuryId,
    amount,
    note,
    requestKey,
  }: ReturnType<typeof handOverCustody.parse>,
) {
  return recordMovement(
    ctx,
    requestKey,
    {
      type: 'CUSTODY_HANDOVER',
      amount,
      note,
      fromTreasuryId: treasuryId,
      toCustodianId: userId,
    },
    async () => {
      if (!(await repo.findPerson(ctx.tx, userId)).isActive)
        throw refuse(
          'PERSON_INACTIVE',
          copy.stoppedPerson,
          copy.stoppedPersonFix,
        );
    },
  );
}
/** Brings a عهدة to zero: the person returns what they hold, or the treasury pays what they are owed. */
export function settle(
  ctx: Context,
  userId: number,
  {
    treasuryId,
    balance,
    note,
    requestKey,
  }: ReturnType<typeof settleCustody.parse>,
) {
  const amount = absoluteAmount(balance);
  return recordMovement(
    ctx,
    requestKey,
    amountSign(balance) > 0
      ? {
          type: 'CUSTODY_RETURN',
          amount,
          note,
          fromCustodianId: userId,
          toTreasuryId: treasuryId,
        }
      : {
          type: 'CUSTODY_PAYOUT',
          amount,
          note,
          fromTreasuryId: treasuryId,
          toCustodianId: userId,
        },
    async () => {
      await repo.findPerson(ctx.tx, userId);
      const current = await repo.balanceOf(ctx.tx, { custodianId: userId });
      if (amountSign(subtractAmounts(current, balance)) !== 0)
        throw refuse(
          'CUSTODY_BALANCE_CHANGED',
          copy.balanceChanged,
          copy.balanceChangedFix,
        );
    },
  );
}
