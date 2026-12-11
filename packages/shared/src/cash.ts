import { Decimal } from 'decimal.js';
import { z } from 'zod';

import { id, pagination, userFilters } from './access.js';
import { amount, quantity as positiveAmount } from './lifecycle/model.js';

/**
 * Every movement of money is one row with a source and a destination. A missing side means
 * money entering or leaving the company. Balances are always the sum of these rows.
 */
export const cashMovementTypes = [
  'OPENING',
  'DEPOSIT',
  'WITHDRAWAL',
  'TRANSFER',
  'CUSTODY_HANDOVER',
  'CUSTODY_RETURN',
  'CUSTODY_PAYOUT',
  'SITE_COST',
  'REVERSAL',
] as const;
export type CashMovementType = (typeof cashMovementTypes)[number];

const text = z
  .string()
  .trim()
  .max(500)
  .refine((value) => !value.includes('\0'));
export const cashNote = text;
const requiredNote = text.pipe(z.string().min(1));
const optionalNote = text.default('');
// One key per opened form. Sending it again returns the first result instead of moving money twice.
export const requestKey = z.uuid();
const name = z.string().trim().min(1).max(200);

export const createTreasury = z.strictObject({
  name,
  openingBalance: amount.default('0'),
  requestKey,
});
export const editTreasury = z
  .strictObject({ name: name.optional(), isActive: z.boolean().optional() })
  .refine((input) => Object.keys(input).length > 0);

const external = z.strictObject({
  type: z.enum(['DEPOSIT', 'WITHDRAWAL']),
  treasuryId: id,
  amount: positiveAmount,
  note: requiredNote,
  requestKey,
});
const transfer = z
  .strictObject({
    type: z.literal('TRANSFER'),
    treasuryId: id,
    toTreasuryId: id,
    amount: positiveAmount,
    note: optionalNote,
    requestKey,
  })
  .refine((input) => input.treasuryId !== input.toTreasuryId, {
    path: ['toTreasuryId'],
  });
export const moveTreasuryCash = z.union([external, transfer]);
export type MoveTreasuryCash = z.infer<typeof moveTreasuryCash>;

export const reverseCashMovement = z.strictObject({
  reason: requiredNote,
  requestKey,
});
export const handOverCustody = z.strictObject({
  treasuryId: id,
  amount: positiveAmount,
  note: optionalNote,
  requestKey,
});
// The balance the accountant saw. The server refuses the settlement if it has changed since.
export const settleCustody = z.strictObject({
  treasuryId: id,
  balance: z
    .string()
    .regex(/^-?(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/)
    .refine((value) => /[1-9]/.test(value)),
  note: optionalNote,
  requestKey,
});
export const cashPage = pagination;
export const custodyFilters = userFilters.pick({
  page: true,
  pageSize: true,
  search: true,
});

export function subtractAmounts(a: string, b: string) {
  return new Decimal(a).minus(b).toFixed(2);
}
export function amountSign(value: string) {
  const decimal = new Decimal(value);
  return decimal.isZero() ? 0 : decimal.isNegative() ? -1 : 1;
}
export function absoluteAmount(value: string) {
  return new Decimal(value).abs().toFixed(2);
}
