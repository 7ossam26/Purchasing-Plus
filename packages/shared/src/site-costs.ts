import { z } from 'zod';

import { id, pagination, userFilters } from './access.js';
import { cashNote, requestKey } from './cash.js';
import { createUnit, editUnit } from './catalog/schemas.js';
import { cairoDay } from './formatters.js';
import { quantity as positiveAmount, sumAmounts } from './lifecycle/model.js';

/** Today's calendar date in Cairo as YYYY-MM-DD. */
export function cairoToday(now: Date) {
  return new Date(cairoDay(now) * 86_400_000).toISOString().slice(0, 10);
}

export const createExpenseType = createUnit;
export const editExpenseType = editUnit;

const day = z.iso
  .date()
  .refine((value) => value >= '2000-01-01' && value < '2100-01-01');
const item = z.strictObject({
  catalogItemId: id,
  quantity: positiveAmount,
  lineTotal: positiveAmount,
});
const fields = {
  siteId: id,
  // Null is «خامات», a direct purchase of materials. Anything else is an expense type.
  typeId: id.nullable().default(null),
  description: cashNote.pipe(z.string().min(1)),
  spentOn: day,
  amount: positiveAmount,
  items: z.array(item).max(50).default([]),
  requestKey,
};
function checkItems(
  input: {
    typeId: number | null;
    amount: string;
    items: z.infer<typeof item>[];
  },
  ctx: z.RefinementCtx,
) {
  if (!input.items.length) return;
  const ids = input.items.map(({ catalogItemId }) => catalogItemId);
  if (input.typeId !== null || new Set(ids).size !== ids.length)
    ctx.addIssue({ code: 'custom', path: ['items'], message: 'items' });
  // Zod still runs this check when a field is malformed, and only real amounts can be added.
  const amounts = [input.amount, ...input.items.map((line) => line.lineTotal)];
  if (!amounts.every((value) => positiveAmount.safeParse(value).success))
    return;
  // With items, the amount is their sum. Two different totals could never both be right.
  if (
    sumAmounts(input.items.map(({ lineTotal }) => lineTotal)) !==
    sumAmounts([input.amount])
  )
    ctx.addIssue({ code: 'custom', path: ['amount'], message: 'amount' });
}
/** Paid from the signed-in person's own عهدة. */
export const createDirectPurchase = z
  .strictObject(fields)
  .superRefine(checkItems);
/** Recorded by accounting, paid from a treasury or from anyone's عهدة. */
export const recordSiteCost = z
  .strictObject({
    ...fields,
    payer: z.strictObject({ kind: z.enum(['treasury', 'custody']), id }),
  })
  .superRefine(checkItems);
export type SiteCostInput = z.infer<typeof createDirectPurchase>;

const period = { from: day.optional(), to: day.optional() };
const validPeriod = ({ from, to }: { from?: string; to?: string }) =>
  (!from && !to) || Boolean(from && to && from <= to);
export const siteCostPeriod = z
  .strictObject(period)
  .refine(validPeriod, { path: ['from'] });
export const siteCostFilters = pagination
  .extend({
    ...period,
    payer: z
      .string()
      .regex(/^(?:treasury|custody)-[1-9]\d{0,8}$/)
      .transform((value) => {
        const [kind, payerId] = value.split('-');
        return {
          kind: kind as 'treasury' | 'custody',
          id: Number(payerId),
        };
      })
      .optional(),
  })
  .refine(validPeriod, { path: ['from'] });
export const siteCostSites = userFilters.pick({
  page: true,
  pageSize: true,
  search: true,
});
export const siteCostImageLimit = 5;
