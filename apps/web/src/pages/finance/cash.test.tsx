import { formatMoney } from '@purchasing-plus/shared';
import { ar, cashUi as copy } from '@purchasing-plus/shared/i18n/ar';
import type { PermissionKey } from '@purchasing-plus/shared/permissions';
import { QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';

import { createQueryClient } from '../../app/query.js';
import { routes } from '../../app/routes.js';
import { newRequestKey, type CashMovement } from '../../lib/api/cash.js';

const office = { id: 1, name: 'المكتب', isActive: true, balance: '700.00' };
const bank = { id: 2, name: 'البنك', isActive: true, balance: '50.00' };
const closed = { id: 3, name: 'القديمة', isActive: false, balance: '0.00' };
const engineer = { id: 8, name: 'م. أحمد', isActive: true };
const handover: CashMovement = {
  id: 12,
  at: '2026-12-11T09:00:00.000Z',
  type: 'CUSTODY_HANDOVER',
  amount: '300.00',
  note: 'مشوار الموقع',
  actorName: 'المحاسب',
  from: { kind: 'treasury', id: office.id, name: office.name },
  to: { kind: 'custody', id: engineer.id, name: engineer.name },
  siteCost: null,
  reversesId: null,
  reversedById: null,
  canReverse: true,
};
const accounting: PermissionKey[] = [
  'treasuries.view',
  'treasuries.manage',
  'treasuries.move',
  'treasuries.reverse',
  'custodies.view',
  'custodies.viewAll',
  'custodies.handOver',
  'custodies.settle',
];
type Write = { path: string; body: Record<string, unknown> };

function setup(
  url: string,
  permissions: PermissionKey[],
  {
    balance = '300.00',
    respond,
  }: { balance?: string; respond?: (write: Write) => Response } = {},
) {
  const writes: Write[] = [];
  const reads: string[] = [];
  const page = (items: unknown[]) => ({
    items,
    total: items.length,
    page: 1,
    pageSize: 25,
  });
  const answer = (path: string): unknown => {
    if (path === '/me')
      return {
        user: { id: 8, name: engineer.name, username: 'ahmed' },
        roleName: 'حساب تجربة',
        roleId: 1,
        isSuperadmin: false,
        siteScope: 'ASSIGNED',
        sites: [],
        permissions,
      };
    if (path === '/treasuries')
      return { items: [office, bank, closed], total: '750.00' };
    if (path === '/treasuries/1') return office;
    if (path.endsWith('/movements')) return page([handover]);
    if (path === '/custodies')
      return {
        ...page([
          { ...engineer, balance },
          { id: 9, name: 'سارة', isActive: false, balance: '-40.00' },
        ]),
        held: '300.00',
        owed: '40.00',
      };
    if (path === '/custodies/people')
      return page([{ id: 8, name: engineer.name, username: 'ahmed' }]);
    if (path === '/custodies/8' || path === '/custodies/me')
      return { person: engineer, balance };
    return { items: [], queues: [], unread: 0 };
  };
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string, init?: RequestInit) => {
      const path = new URL(input, 'http://localhost').pathname.replace(
        '/api/v1',
        '',
      );
      if (init?.method && init.method !== 'GET') {
        const write = { path, body: JSON.parse(String(init.body)) };
        writes.push(write);
        return Promise.resolve(
          respond?.(write) ?? Response.json(handover, { status: 201 }),
        );
      }
      reads.push(path);
      return Promise.resolve(Response.json(answer(path)));
    }),
  );
  const router = createMemoryRouter(routes, { initialEntries: [url] });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, writes, reads };
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const title = (name: string) =>
  screen.findByRole('heading', { level: 1, name });
const press = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name }));
const type = (element: HTMLElement, value: string) =>
  fireEvent.change(element, { target: { value } });
const submit = (dialog: HTMLElement) =>
  fireEvent.submit(dialog.querySelector('form')!);

it('lists the treasuries with their balances and the company total', async () => {
  setup('/finance/treasuries', accounting);
  await title(copy.treasuries);
  const row = await screen.findByRole('link', { name: /المكتب/ });
  expect(row.getAttribute('href')).toBe('/finance/treasuries/1');
  expect(row.textContent).toContain(formatMoney('700.00'));
  expect(
    screen.getByText(copy.totalInTreasuries).parentElement?.textContent,
  ).toContain(formatMoney('750.00'));
});

it('adds a treasury with its opening balance', async () => {
  const { writes } = setup('/finance/treasuries', accounting);
  await title(copy.treasuries);
  press(copy.addTreasury);
  const dialog = screen.getByRole('dialog', { name: copy.addTreasury });
  submit(dialog);
  expect(within(dialog).getByText(copy.invalidName)).toBeTruthy();
  expect(writes).toEqual([]);
  type(within(dialog).getByLabelText(copy.treasuryName), 'الفرع');
  type(within(dialog).getByLabelText(copy.openingBalance), '١٢٥٠٫٥');
  submit(dialog);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(writes[0]).toMatchObject({
    path: '/treasuries',
    body: { name: 'الفرع', openingBalance: '1250.5' },
  });
});

it('transfers only to another running treasury', async () => {
  const { writes } = setup('/finance/treasuries/1', accounting);
  await title(office.name);
  press(copy.transfer);
  const dialog = screen.getByRole('dialog', { name: copy.transferTitle });
  const target = await within(dialog).findByLabelText<HTMLSelectElement>(
    copy.toTreasury,
  );
  expect([...target.options].map(({ value }) => value)).toEqual(['', '2']);
  submit(dialog);
  expect(within(dialog).getByText(copy.chooseTreasury)).toBeTruthy();
  expect(within(dialog).getByText(copy.invalidAmount)).toBeTruthy();
  type(target, '2');
  type(within(dialog).getByLabelText(copy.amount), '25');
  submit(dialog);
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0]).toMatchObject({
    path: '/treasuries/movements',
    body: { type: 'TRANSFER', treasuryId: 1, toTreasuryId: 2, amount: '25' },
  });
});

it('requires a statement before money leaves the company', async () => {
  const { writes } = setup('/finance/treasuries/1', accounting);
  await title(office.name);
  press(copy.withdraw);
  const dialog = screen.getByRole('dialog', { name: copy.withdraw });
  type(within(dialog).getByLabelText(copy.amount), '25');
  submit(dialog);
  expect(within(dialog).getByText(copy.invalidNote)).toBeTruthy();
  expect(writes).toEqual([]);
});

it('hands a chosen person an amount from the chosen treasury', async () => {
  const { writes } = setup('/finance/custodies', accounting);
  await title(copy.custodies);
  press(copy.handOver);
  const dialog = screen.getByRole('dialog', { name: copy.handOver });
  const treasury = await within(dialog).findByLabelText(copy.fromTreasury);
  submit(dialog);
  expect(within(dialog).getByText(copy.choosePerson)).toBeTruthy();
  fireEvent.click(
    await within(dialog).findByRole('button', { name: /م\. أحمد/ }),
  );
  expect(within(dialog).queryByText(copy.choosePerson)).toBeNull();
  type(treasury, '1');
  type(within(dialog).getByLabelText(copy.amount), '300');
  submit(dialog);
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0]).toMatchObject({
    path: '/custodies/8/handovers',
    body: { treasuryId: 1, amount: '300', note: '' },
  });
});

it('retries a dropped save with the same key, so the money moves once', async () => {
  let attempts = 0;
  const { writes } = setup('/finance/custodies/8', accounting, {
    respond: () =>
      ++attempts === 1
        ? Response.json(
            { error: 'INTERNAL_ERROR', message: 'الخدمة وقفت' },
            { status: 500 },
          )
        : Response.json(handover, { status: 201 }),
  });
  await title(engineer.name);
  press(copy.handOver);
  const dialog = screen.getByRole('dialog');
  type(await within(dialog).findByLabelText(copy.fromTreasury), '1');
  type(within(dialog).getByLabelText(copy.amount), '300');
  submit(dialog);
  await within(dialog).findByText('الخدمة وقفت');
  submit(dialog);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(writes).toHaveLength(2);
  expect(writes[0]!.body.requestKey).toBe(writes[1]!.body.requestKey);
  expect(writes[0]!.body.requestKey).toMatch(/^[\da-f-]{36}$/);
});

it.each([
  ['300.00', copy.held, copy.settleInto],
  ['-40.00', copy.owed, copy.settleFrom],
])(
  'settles a balance of %s in the right direction',
  async (balance, words, field) => {
    const { writes } = setup('/finance/custodies/8', accounting, { balance });
    await title(engineer.name);
    expect(screen.getByText(words)).toBeTruthy();
    press(copy.settle);
    const dialog = screen.getByRole('dialog', { name: copy.settle });
    type(await within(dialog).findByLabelText(field), '2');
    submit(dialog);
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toMatchObject({
      path: '/custodies/8/settlements',
      body: { treasuryId: 2, balance },
    });
  },
);

it('offers no settlement for an empty عهدة', async () => {
  setup('/finance/custodies/8', accounting, { balance: '0.00' });
  await title(engineer.name);
  expect(screen.getByText(copy.settled)).toBeTruthy();
  expect(screen.queryByRole('button', { name: copy.settle })).toBeNull();
});

it('reverses a movement with a reason', async () => {
  const { writes } = setup('/finance/treasuries/1', accounting);
  expect(
    await screen.findByText(copy.types.handedOver(engineer.name)),
  ).toBeTruthy();
  press(copy.reverse);
  const dialog = screen.getByRole('dialog', { name: copy.reverseTitle });
  submit(dialog);
  expect(within(dialog).getByText(copy.invalidReason)).toBeTruthy();
  type(within(dialog).getByLabelText(copy.reverseReason), 'الشخص غلط');
  submit(dialog);
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0]).toMatchObject({
    path: '/treasuries/movements/12/reverse',
    body: { reason: 'الشخص غلط' },
  });
});

it('opens a person’s own عهدة directly, read-only, without asking for anyone else', async () => {
  const { router, reads } = setup('/finance/custodies', ['custodies.view']);
  await title(copy.myCustody);
  expect(
    await screen.findByText(copy.types.received(office.name)),
  ).toBeTruthy();
  expect(screen.getByText(copy.ownHeld)).toBeTruthy();
  for (const name of [copy.handOver, copy.settle])
    expect(screen.queryByRole('button', { name })).toBeNull();
  expect(reads).toContain('/custodies/me');
  expect(reads.some((path) => path.startsWith('/treasuries'))).toBe(false);
  expect(reads).not.toContain('/custodies');
  await router.navigate('/finance/custodies/9');
  await screen.findByRole('heading', { name: ar.errors.denied });
});

it('shows a viewer of treasuries no way to move money', async () => {
  setup('/finance/treasuries/1', ['treasuries.view']);
  await title(office.name);
  for (const name of [
    copy.deposit,
    copy.withdraw,
    copy.transfer,
    copy.editTreasury,
    copy.stop,
  ])
    expect(screen.queryByRole('button', { name })).toBeNull();
});

it.each([
  ['/finance/treasuries/1', office.name],
  ['/finance/custodies', copy.custodies],
])('checks accessibility at %s', async (path, heading) => {
  setup(path, accounting);
  await title(heading);
  await waitFor(() =>
    expect(screen.queryByLabelText(ar.common.loading)).toBeNull(),
  );
  expect((await axe(document.body)).violations).toEqual([]);
});

it('creates distinct version 4 keys', () => {
  const keys = Array.from({ length: 20 }, newRequestKey);
  expect(new Set(keys).size).toBe(20);
  for (const key of keys)
    expect(key).toMatch(
      /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/,
    );
});
