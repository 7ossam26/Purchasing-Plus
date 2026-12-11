import { cairoToday, formatMoney } from '@purchasing-plus/shared';
import {
  ar,
  cashUi,
  costUi as copy,
  masterData,
} from '@purchasing-plus/shared/i18n/ar';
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
import type { SiteCost, SiteSummary } from '../../lib/api/site-costs.js';

const site = { id: 3, name: 'موقع الشرق' };
const labour = { id: 5, name: 'يوميات عمال' };
const cost: SiteCost = {
  id: 21,
  movementId: 40,
  site,
  type: null,
  description: 'أسمنت من مخزن النور',
  spentOn: '2026-12-10',
  recordedAt: '2026-12-10T09:00:00.000Z',
  recordedBy: 'م. أحمد',
  amount: '500.00',
  payer: { kind: 'custody', id: 8, name: 'م. أحمد' },
  items: [],
  images: [],
  reversedById: null,
  canReverse: true,
  canAddImage: true,
};
const summary: SiteSummary = {
  site: { ...site, isActive: true },
  total: '750.00',
  byPayer: [
    { kind: 'custody', id: 8, name: 'م. أحمد', amount: '500.00', count: 1 },
    { kind: 'treasury', id: 1, name: 'المكتب', amount: '250.00', count: 1 },
  ],
  byType: [
    { id: null, name: null, amount: '500.00', count: 1 },
    { ...labour, amount: '250.00', count: 1 },
  ],
  orders: { amount: '9000.00', fee: '100.00' },
};
const buyer: PermissionKey[] = [
  'directPurchases.view',
  'custodies.view',
  'catalog.view',
];
const accounting: PermissionKey[] = [
  'siteCosts.view',
  'siteCosts.record',
  'treasuries.view',
  'treasuries.reverse',
  'custodies.view',
  'custodies.viewAll',
];
type Write = { path: string; body: unknown };

function setup(
  url: string,
  permissions: PermissionKey[],
  {
    entries = [cost],
    respond,
  }: {
    entries?: SiteCost[];
    respond?: (write: Write) => Response | undefined;
  } = {},
) {
  const writes: Write[] = [];
  const reads: URL[] = [];
  const page = (items: unknown[]) => ({
    items,
    total: items.length,
    page: 1,
    pageSize: 25,
  });
  const answer = (path: string): unknown => {
    switch (path) {
      case '/me':
        return {
          user: { id: 8, name: 'م. أحمد', username: 'ahmed' },
          roleName: 'حساب تجربة',
          roleId: 1,
          isSuperadmin: false,
          siteScope: 'ASSIGNED',
          sites: [],
          permissions,
        };
      case '/direct-purchases/options':
      case '/site-costs/options':
        return { sites: [site], types: [labour] };
      case '/direct-purchases':
      case '/site-costs/sites/3/entries':
        return page(entries);
      case '/site-costs/sites':
        return {
          ...page([{ ...site, isActive: true, amount: '750.00' }]),
          amount: '750.00',
        };
      case '/site-costs/sites/3':
        return summary;
      case '/site-costs/people':
        return page([{ id: 8, name: 'م. أحمد', username: 'ahmed' }]);
      case '/custodies/me':
        return {
          person: { id: 8, name: 'م. أحمد', isActive: true },
          balance: '1000.00',
        };
      case '/treasuries':
        return {
          items: [{ id: 1, name: 'المكتب', isActive: true, balance: '90.00' }],
          total: '90.00',
        };
      case '/catalog/categories':
        return [{ id: 2, name: 'مواد' }];
      case '/catalog/search':
        return page([
          { id: 70, name: 'أسمنت', code: 'MAT-1', unit: { name: 'شيكارة' } },
        ]);
      default:
        return { ...page([]), queues: [], unread: 0 };
    }
  };
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string, init?: RequestInit) => {
      const url = new URL(input, 'http://localhost');
      const path = url.pathname.replace('/api/v1', '');
      if (init?.method && init.method !== 'GET') {
        const write = {
          path,
          body:
            init.body instanceof FormData
              ? init.body
              : JSON.parse(String(init.body)),
        };
        writes.push(write);
        return Promise.resolve(
          respond?.(write) ?? Response.json(cost, { status: 201 }),
        );
      }
      reads.push(url);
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
const type = (element: HTMLElement, value: string) =>
  fireEvent.change(element, { target: { value } });
const submit = (dialog: HTMLElement) =>
  fireEvent.submit(dialog.querySelector('form')!);
async function openForm(button: string) {
  fireEvent.click(await screen.findByRole('button', { name: button }));
  const dialog = screen.getByRole('dialog', { name: button });
  await within(dialog).findByLabelText(copy.description);
  return dialog;
}
const direct = '/procurement/materials/direct';

it('buys from the person’s own عهدة for their only site without asking for a payer', async () => {
  const { writes, reads } = setup(direct, buyer);
  await title(copy.direct);
  expect(await screen.findByText(cashUi.ownHeld)).toBeTruthy();
  const dialog = await openForm(copy.record);
  const form = within(dialog);
  expect(form.queryByLabelText(copy.site)).toBeNull();
  expect(form.queryByText(copy.payer)).toBeNull();
  submit(dialog);
  expect(form.getByText(copy.invalid.description)).toBeTruthy();
  expect(form.getByText(copy.invalid.amount)).toBeTruthy();
  expect(writes).toEqual([]);
  type(form.getByLabelText(copy.description), 'أسمنت');
  type(form.getByLabelText(copy.amount), '500');
  submit(dialog);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({
    path: '/direct-purchases',
    body: {
      siteId: 3,
      typeId: null,
      description: 'أسمنت',
      spentOn: cairoToday(new Date()),
      amount: '500',
      items: [],
    },
  });
  expect(reads.some(({ pathname }) => pathname.includes('treasuries'))).toBe(
    false,
  );
});

it('totals the chosen items instead of asking for an amount', async () => {
  const { writes } = setup(direct, buyer);
  const dialog = await openForm(copy.record);
  const form = within(dialog);
  type(form.getByLabelText(copy.description), 'أسمنت');
  fireEvent.click(form.getByRole('button', { name: copy.addItem }));
  await form.findByRole('option', { name: 'مواد' });
  type(form.getByLabelText(copy.category), '2');
  type(form.getByLabelText(copy.searchItem), 'أسم');
  fireEvent.click(await form.findByRole('button', { name: /MAT-1/ }));
  expect(form.queryByLabelText(copy.amount)).toBeNull();
  submit(dialog);
  expect(form.getByText(copy.invalid.items)).toBeTruthy();
  type(form.getByLabelText(copy.quantityOf('أسمنت', 'شيكارة')), '10');
  type(form.getByLabelText(copy.totalOf('أسمنت')), '450.50');
  submit(dialog);
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0]!.body).toMatchObject({
    amount: '450.50',
    items: [{ catalogItemId: 70, quantity: '10', lineTotal: '450.50' }],
  });
});

it('drops the items when the cost is not materials', async () => {
  const { writes } = setup(direct, buyer);
  const dialog = await openForm(copy.record);
  const form = within(dialog);
  type(form.getByLabelText(copy.type), '5');
  expect(form.queryByText(copy.items)).toBeNull();
  type(form.getByLabelText(copy.description), 'يوميات');
  type(form.getByLabelText(copy.amount), '300');
  submit(dialog);
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0]!.body).toMatchObject({ typeId: 5, items: [] });
});

it('uploads the invoice photo after saving, and a lost photo is not a failed save', async () => {
  const { writes } = setup(direct, buyer, {
    respond: ({ path }) =>
      path.endsWith('/images')
        ? Response.json({ error: 'X', message: 'x' }, { status: 503 })
        : undefined,
  });
  const dialog = await openForm(copy.record);
  const form = within(dialog);
  type(form.getByLabelText(copy.description), 'أسمنت');
  type(form.getByLabelText(copy.amount), '500');
  fireEvent.change(form.getByLabelText(copy.photos), {
    target: { files: [new File(['x'], 'invoice.jpg', { type: 'image/jpeg' })] },
  });
  submit(dialog);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(writes.map(({ path }) => path)).toEqual([
    '/direct-purchases',
    '/direct-purchases/21/images',
  ]);
  expect(await screen.findByText(copy.photoFailed)).toBeTruthy();
});

it('answers who spent what on a site, and filters the history by payer', async () => {
  const { reads } = setup('/sites/costs/3', accounting);
  await title(site.name);
  expect(screen.getByText(copy.total).parentElement?.textContent).toContain(
    formatMoney('750.00'),
  );
  expect(screen.getByText(copy.ordersHint)).toBeTruthy();
  const payer = screen.getByRole('button', {
    name: new RegExp(copy.fromCustody('م. أحمد')),
  });
  expect(payer.textContent).toContain(formatMoney('500.00'));
  fireEvent.click(payer);
  await waitFor(() =>
    expect(
      reads.some(
        ({ searchParams }) => searchParams.get('payer') === 'custody-8',
      ),
    ).toBe(true),
  );
  expect(payer.getAttribute('aria-pressed')).toBe('true');
});

it('asks for a period only once both dates are in order', async () => {
  const { reads } = setup('/sites/costs/3', accounting);
  await title(site.name);
  type(screen.getByLabelText(copy.from), '2026-12-10');
  type(screen.getByLabelText(copy.to), '2026-12-01');
  expect(await screen.findByText(copy.invalid.period)).toBeTruthy();
  expect(reads.some(({ searchParams }) => searchParams.has('from'))).toBe(
    false,
  );
  type(screen.getByLabelText(copy.to), '2026-12-31');
  await waitFor(() =>
    expect(
      reads.filter(
        ({ searchParams }) =>
          searchParams.get('from') === '2026-12-10' &&
          searchParams.get('to') === '2026-12-31',
      ).length,
    ).toBeGreaterThan(1),
  );
});

it.each([
  ['treasury', copy.payerKinds.treasury, { kind: 'treasury', id: 1 }],
  ['custody', copy.payerKinds.custody, { kind: 'custody', id: 8 }],
])('records a site cost paid from a %s', async (kind, label, payer) => {
  const { writes } = setup('/sites/costs/3', accounting);
  const dialog = await openForm(copy.recordForSite);
  const form = within(dialog);
  type(form.getByLabelText(copy.type), '5');
  type(form.getByLabelText(copy.description), 'يوميات');
  type(form.getByLabelText(copy.amount), '300');
  fireEvent.click(form.getByRole('radio', { name: label }));
  submit(dialog);
  expect(form.getByText(copy.invalid.payer)).toBeTruthy();
  if (kind === 'treasury')
    type(await form.findByRole('combobox', { name: label }), '1');
  else fireEvent.click(await form.findByRole('button', { name: /م\. أحمد/ }));
  submit(dialog);
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0]).toMatchObject({
    path: '/site-costs',
    body: { siteId: 3, typeId: 5, amount: '300', payer },
  });
});

it('keeps a reversed cost in the history, marked and without actions', async () => {
  setup('/sites/costs/3', accounting, {
    entries: [
      { ...cost, reversedById: 41, canReverse: false, canAddImage: false },
    ],
  });
  expect(await screen.findByText(copy.reversed)).toBeTruthy();
  expect(screen.queryByRole('button', { name: cashUi.reverse })).toBeNull();
  expect(screen.queryByRole('button', { name: copy.addPhoto })).toBeNull();
});

it('shows a viewer of site costs no way to record one', async () => {
  setup('/sites/costs/3', ['siteCosts.view']);
  await title(site.name);
  expect(screen.queryByRole('button', { name: copy.recordForSite })).toBeNull();
});

it('lists expense types under the master data hub', async () => {
  const { router } = setup('/master-data', [
    'masterData.view',
    'expenseTypes.view',
  ]);
  await title(masterData.hub);
  fireEvent.click(
    screen.getByRole('link', { name: new RegExp(copy.expenseTypes) }),
  );
  await title(copy.expenseTypes);
  expect(router.state.location.pathname).toBe('/master-data/expense-types');
});

it.each([
  [direct, buyer, copy.direct],
  ['/sites/costs', accounting, copy.costs],
  ['/sites/costs/3', accounting, site.name],
] as const)('checks accessibility at %s', async (path, keys, heading) => {
  setup(path, [...keys]);
  await title(heading);
  await waitFor(() =>
    expect(screen.queryByLabelText(ar.common.loading)).toBeNull(),
  );
  expect((await axe(document.body)).violations).toEqual([]);
});
