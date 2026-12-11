import { describe, expect, it } from 'vitest';

import {
  absoluteAmount,
  amountSign,
  createTreasury,
  editTreasury,
  handOverCustody,
  moveTreasuryCash,
  settleCustody,
  subtractAmounts,
} from '../src/index.js';

const requestKey = '3f1c9a52-6a0e-4c57-9d0b-1f2e3d4c5b6a';

describe('cash inputs', () => {
  it('accept only positive decimal strings for a movement', () => {
    const input = { treasuryId: 1, requestKey };
    for (const amount of ['0', '0.00', '-5', '1.234', '1e3', '٥', 5])
      expect(handOverCustody.safeParse({ ...input, amount }).success).toBe(
        false,
      );
    expect(handOverCustody.parse({ ...input, amount: '1500.50' })).toEqual({
      ...input,
      amount: '1500.50',
      note: '',
    });
  });
  it('require a statement when money enters or leaves the company', () => {
    const input = { type: 'DEPOSIT', treasuryId: 1, amount: '10', requestKey };
    expect(moveTreasuryCash.safeParse({ ...input, note: '  ' }).success).toBe(
      false,
    );
    expect(
      moveTreasuryCash.safeParse({ ...input, note: 'دفعة من العميل' }).success,
    ).toBe(true);
  });
  it('refuse a transfer from a treasury to itself', () => {
    const input = { type: 'TRANSFER', treasuryId: 1, amount: '10', requestKey };
    expect(
      moveTreasuryCash.safeParse({ ...input, toTreasuryId: 1 }).success,
    ).toBe(false);
    expect(
      moveTreasuryCash.safeParse({ ...input, toTreasuryId: 2 }).success,
    ).toBe(true);
  });
  it('settle a positive or negative balance but never an empty one', () => {
    const input = { treasuryId: 1, requestKey };
    for (const balance of ['250.00', '-250.00'])
      expect(settleCustody.safeParse({ ...input, balance }).success).toBe(true);
    for (const balance of ['0.00', '-0', '--5', '+5'])
      expect(settleCustody.safeParse({ ...input, balance }).success).toBe(
        false,
      );
  });
  it('allow an opening balance of zero and refuse empty edits', () => {
    expect(createTreasury.parse({ name: ' المكتب ', requestKey })).toEqual({
      name: 'المكتب',
      openingBalance: '0',
      requestKey,
    });
    expect(
      createTreasury.safeParse({ name: 'x', openingBalance: '-1', requestKey })
        .success,
    ).toBe(false);
    expect(editTreasury.safeParse({}).success).toBe(false);
  });
});

it('does money arithmetic on decimal strings', () => {
  expect(subtractAmounts('0.30', '0.10')).toBe('0.20');
  expect(subtractAmounts('100', '250.5')).toBe('-150.50');
  expect(['5', '0.00', '-0.01'].map(amountSign)).toEqual([1, 0, -1]);
  expect(absoluteAmount('-150.50')).toBe('150.50');
});
