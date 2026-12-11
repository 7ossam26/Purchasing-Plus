import { describe, expect, it } from 'vitest';

import {
  cairoToday,
  createDirectPurchase,
  recordSiteCost,
  siteCostFilters,
  siteCostPeriod,
} from '../src/index.js';

const input = {
  siteId: 1,
  description: 'أسمنت',
  spentOn: '2026-12-10',
  amount: '500',
  requestKey: '3f1c9a52-6a0e-4c57-9d0b-1f2e3d4c5b6a',
};
const line = { catalogItemId: 7, quantity: '10', lineTotal: '500.00' };
const paths = (value: object) => {
  const result = createDirectPurchase.safeParse(value);
  return result.success
    ? []
    : result.error.issues.map(({ path }) => String(path[0]));
};

it('names today by the Cairo calendar, across midnight and the year', () => {
  expect(cairoToday(new Date('2026-12-11T21:59:00Z'))).toBe('2026-12-11');
  expect(cairoToday(new Date('2026-12-11T22:00:00Z'))).toBe('2026-12-12');
  expect(cairoToday(new Date('2026-12-31T22:30:00Z'))).toBe('2027-01-01');
});

describe('site cost input', () => {
  it('defaults to materials without items', () => {
    expect(createDirectPurchase.parse(input)).toMatchObject({
      typeId: null,
      items: [],
    });
  });
  it('accepts items only for materials, without repeats, that add up', () => {
    expect(paths({ ...input, items: [line] })).toEqual([]);
    expect(paths({ ...input, items: [line], typeId: 3 })).toEqual(['items']);
    expect(paths({ ...input, items: [line, line], amount: '1000' })).toEqual([
      'items',
    ]);
    expect(paths({ ...input, items: [line], amount: '499.99' })).toEqual([
      'amount',
    ]);
  });
  it('reports malformed item amounts instead of adding them', () => {
    for (const lineTotal of ['', 'x', '0', '-1'])
      // One field can fail more than one rule; what matters is that only it is reported.
      expect([
        ...new Set(paths({ ...input, items: [{ ...line, lineTotal }] })),
      ]).toEqual(['items']);
  });
  it('requires a payer only when accounting records it', () => {
    expect(
      createDirectPurchase.safeParse({ ...input, payer: {} }).success,
    ).toBe(false);
    expect(recordSiteCost.safeParse(input).success).toBe(false);
    expect(
      recordSiteCost.safeParse({ ...input, payer: { kind: 'custody', id: 2 } })
        .success,
    ).toBe(true);
  });
});

describe('site cost filters', () => {
  it('take a whole ordered period or none', () => {
    const valid = (value: object) => siteCostPeriod.safeParse(value).success;
    expect(valid({})).toBe(true);
    expect(valid({ from: '2026-12-01', to: '2026-12-01' })).toBe(true);
    expect(valid({ from: '2026-12-02', to: '2026-12-01' })).toBe(false);
    expect(valid({ from: '2026-12-02' })).toBe(false);
    expect(valid({ from: '2026-02-30', to: '2026-03-01' })).toBe(false);
  });
  it('read the payer from its kind and id', () => {
    expect(siteCostFilters.parse({ payer: 'custody-12' }).payer).toEqual({
      kind: 'custody',
      id: 12,
    });
    expect(siteCostFilters.safeParse({ payer: 'bank-1' }).success).toBe(false);
  });
});
