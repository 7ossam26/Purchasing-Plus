import {
  ar,
  masterData,
  purchasingUi,
  requestUi,
  sectionsUi as copy,
} from '@purchasing-plus/shared/i18n/ar';
import {
  modules,
  type PermissionKey,
} from '@purchasing-plus/shared/permissions';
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

import { createQueryClient } from '../app/query.js';
import { routes } from '../app/routes.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function setup(url: string, permissions: PermissionKey[]) {
  vi.stubGlobal(
    'fetch',
    vi.fn((path: string) =>
      Promise.resolve(
        Response.json(
          path.endsWith('/me')
            ? {
                user: { id: 1, name: 'حسن', username: 'hassan' },
                roleName: 'حساب تجربة',
                roleId: 1,
                isSuperadmin: false,
                siteScope: 'ALL',
                sites: [],
                permissions,
              }
            : {
                items: [],
                queues: [],
                sites: [],
                categories: [],
                units: [],
                unread: 0,
                total: 0,
                page: 1,
                pageSize: 25,
              },
        ),
      ),
    ),
  );
  const router = createMemoryRouter(routes, { initialEntries: [url] });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}
const title = (name: string) =>
  screen.findByRole('heading', { level: 1, name });
const tiles = () =>
  within(screen.getByRole('main'))
    .getAllByRole('link')
    .filter((link) => !link.closest('nav'))
    .map((link) => link.getAttribute('href'));
const planned = modules.filter((item) => item.planned);

it('walks from Home through the hubs to the request screens and back up the trail', async () => {
  const router = setup('/', ['requests.view']);
  for (const [label, path] of [
    [copy.procurement.label, '/procurement'],
    [copy.materials.label, '/procurement/materials'],
    [copy.order, '/requests'],
  ] as const) {
    fireEvent.click(
      await screen.findByRole('link', { name: new RegExp('^' + label) }),
    );
    await waitFor(() => expect(router.state.location.pathname).toBe(path));
  }
  await title(requestUi.title);
  const trail = screen.getByRole('navigation', { name: copy.trail });
  expect(
    within(trail)
      .getAllByRole('listitem')
      .map((item) => item.textContent),
  ).toEqual([
    ar.common.home,
    copy.procurement.label,
    copy.materials.label,
    copy.order,
  ]);
  fireEvent.click(
    within(trail).getByRole('link', { name: copy.procurement.label }),
  );
  await title(copy.procurement.label);
});

it('shows a holder of one screen only the branch that leads to it', async () => {
  const router = setup('/', ['directPurchases.view']);
  await screen.findByRole('link', {
    name: new RegExp('^' + copy.procurement.label),
  });
  const home = screen.getByRole('region', { name: ar.navigation.modules });
  expect(within(home).getAllByRole('link')).toHaveLength(1);
  await router.navigate('/procurement');
  await title(copy.procurement.label);
  expect(tiles()).toEqual(['/procurement/materials']);
  await router.navigate('/procurement/materials');
  await title(copy.materials.label);
  expect(tiles()).toEqual(['/procurement/materials/direct']);
});

it.each(['/finance', '/finance/treasuries', '/supplier-accounts'])(
  'refuses a direct link to %s without a key below it',
  async (path) => {
    setup(path, ['requests.view']);
    await screen.findByRole('heading', { name: ar.errors.denied });
  },
);

it.each(planned.map((item) => [item.label, item] as const))(
  'opens «%s» with its own key as an honest, action-free page',
  async (label, item) => {
    setup(item.path, item.anyOf);
    await title(label);
    const main = within(screen.getByRole('main'));
    expect(main.getByText(copy.soon)).toBeTruthy();
    expect(main.getByText(copy.notReady)).toBeTruthy();
    expect(main.queryByRole('button')).toBeNull();
    for (const line of copy.planned[item.id as keyof typeof copy.planned]
      .contents)
      expect(main.getByText(line)).toBeTruthy();
  },
);

it('offers the purchasing workspace as a tab to purchasing staff only', async () => {
  const router = setup('/requests', ['requests.view', 'purchasing.price']);
  fireEvent.click(
    await screen.findByRole('link', { name: purchasingUi.modes }),
  );
  await title(purchasingUi.queue);
  expect(router.state.location.pathname).toBe('/purchasing');
  cleanup();
  setup('/requests', ['requests.view']);
  await title(requestUi.title);
  expect(
    screen.queryByRole('navigation', { name: copy.orderViews }),
  ).toBeNull();
});

it('closes the sites screen back to the hub it was opened from', async () => {
  const keys: PermissionKey[] = ['masterData.view', 'sites.view'];
  const router = setup('/sites', keys);
  fireEvent.click(
    await screen.findByRole('link', {
      name: new RegExp('^' + copy.siteRecords),
    }),
  );
  fireEvent.click(await screen.findByRole('link', { name: ar.common.close }));
  await title(copy.sites.label);
  expect(router.state.location.pathname).toBe('/sites');
  cleanup();
  setup('/master-data/sites', keys);
  fireEvent.click(await screen.findByRole('link', { name: ar.common.close }));
  await title(masterData.hub);
});

it.each([
  ['/procurement', copy.procurement.label],
  ['/procurement/supply', copy.planned.supplyDeals.label],
])('checks accessibility at %s', async (path, heading) => {
  setup(path, ['requests.view', 'supplyDeals.view', 'supplyInstall.view']);
  await title(heading);
  expect((await axe(document.body)).violations).toEqual([]);
});
