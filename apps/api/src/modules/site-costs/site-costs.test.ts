import { randomUUID } from 'node:crypto';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Prisma, type PrismaClient } from '@prisma/client';
import type { PermissionKey } from '@purchasing-plus/shared/permissions';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../../app.js';
import { parseEnv } from '../../config/env.js';
import { LocalStorage } from '../../lib/storage.js';
import { resetDb, testDatabaseUrl } from '../../test/db.js';
import { makeUser, testPassword } from '../../test/factories.js';

const env = parseEnv(process.env);
const root = await mkdtemp(join(tmpdir(), 'site-costs-'));
// 01:30 on 12 December in Cairo, still 11 December in UTC.
const now = new Date('2026-12-11T23:30:00Z');
const app = createApp({
  databaseUrl: testDatabaseUrl(),
  env,
  clock: () => now,
  storage: new LocalStorage(root, env.SESSION_SECRET),
});
const db: PrismaClient = app.locals.db;
const api = request(app);
const photo = await sharp({
  create: { width: 40, height: 30, channels: 3, background: '#fff' },
})
  .png()
  .toBuffer();
type Account = { id: number; cookie: string };
let accountant: Account, engineer: Account, manager: Account, outsider: Account;
let east: number, west: number, office: number;
let labour: number, cement: number, sand: number;

async function login(
  username: string,
  keys: PermissionKey[],
  scope: 'ASSIGNED' | 'ALL',
  sites: number[] = [],
): Promise<Account> {
  const { id } = await makeUser(db, username, keys, scope, sites);
  const res = await api
    .post('/api/v1/auth/login')
    .set('Origin', env.PUBLIC_ORIGIN)
    .send({ username, password: testPassword })
    .expect(204);
  return { id, cookie: String(res.headers['set-cookie']![0]).split(';')[0]! };
}
function call(
  method: 'get' | 'post' | 'patch' | 'delete',
  path: string,
  user: Account,
  body?: object,
) {
  const req = api[method]('/api/v1' + path)
    .set('Origin', env.PUBLIC_ORIGIN)
    .set('Cookie', user.cookie);
  return body ? req.send(body) : req;
}
const buy = (user: Account, body: object = {}) =>
  call('post', '/direct-purchases', user, {
    siteId: east,
    description: 'أسمنت من مخزن النور',
    spentOn: '2026-12-10',
    amount: '500',
    requestKey: randomUUID(),
    ...body,
  });
const record = (body: object) =>
  call('post', '/site-costs', accountant, {
    siteId: east,
    typeId: labour,
    description: 'يوميات الأسبوع',
    spentOn: '2026-12-11',
    amount: '300',
    payer: { kind: 'treasury', id: office },
    requestKey: randomUUID(),
    ...body,
  });
const balance = async (path: string) =>
  (await call('get', path, accountant).expect(200)).body.balance;
const summary = async (query = '', user = accountant) =>
  (await call('get', `/site-costs/sites/${east}${query}`, user).expect(200))
    .body;
const reverse = (movementId: number) =>
  call('post', `/treasuries/movements/${movementId}/reverse`, accountant, {
    reason: 'اتسجلت غلط',
    requestKey: randomUUID(),
  });

beforeAll(async () => {
  await resetDb();
  east = (await db.site.create({ data: { name: 'الشرق' } })).id;
  west = (await db.site.create({ data: { name: 'الغرب' } })).id;
  const node = await db.catalogNode.create({
    data: {
      name: 'مواد',
      sortOrder: 0,
      depth: 0,
      path: '/1/',
      codePrefix: 'MAT',
      iconKey: 'zap',
    },
  });
  const unit = await db.unit.create({ data: { name: 'شيكارة' } });
  const item = async (code: string, name: string) =>
    (
      await db.catalogItem.create({
        data: {
          code,
          name,
          description: '',
          searchText: name,
          nodeId: node.id,
          unitId: unit.id,
        },
      })
    ).id;
  cement = await item('MAT-1', 'أسمنت');
  sand = await item('MAT-2', 'رمل');
  accountant = await login(
    'accountant',
    [
      'treasuries.manage',
      'treasuries.move',
      'treasuries.reverse',
      'custodies.handOver',
      'siteCosts.record',
    ],
    'ALL',
  );
  engineer = await login(
    'engineer',
    ['directPurchases.view', 'custodies.view'],
    'ASSIGNED',
    [east],
  );
  manager = await login('manager', ['siteCosts.view'], 'ASSIGNED', [east]);
  outsider = await login(
    'outsider',
    ['directPurchases.view', 'siteCosts.view'],
    'ASSIGNED',
    [west],
  );
});
beforeEach(async () => {
  await db.$executeRaw(Prisma.sql`
    TRUNCATE TABLE "Treasury", "CashMovement", "SiteCost", "SiteCostItem",
      "SiteCostImage", "ExpenseType", "AuditLog"
  `);
  await db.site.updateMany({ data: { isActive: true } });
  await db.catalogItem.updateMany({ data: { isActive: true } });
  labour = (await db.expenseType.create({ data: { name: 'يوميات عمال' } })).id;
  office = (
    await call('post', '/treasuries', accountant, {
      name: 'المكتب',
      openingBalance: '5000',
      requestKey: randomUUID(),
    }).expect(201)
  ).body.id;
  await call('post', `/custodies/${engineer.id}/handovers`, accountant, {
    treasuryId: office,
    amount: '1000',
    requestKey: randomUUID(),
  }).expect(201);
});
afterAll(async () => {
  await db.$disconnect();
  await rm(root, { recursive: true, force: true });
});

describe('direct purchases', () => {
  it('take the amount from the buyer’s own عهدة and charge the site at once', async () => {
    const res = await buy(engineer).expect(201);
    expect(res.body).toMatchObject({
      site: { id: east, name: 'الشرق' },
      type: null,
      description: 'أسمنت من مخزن النور',
      spentOn: '2026-12-10',
      amount: '500.00',
      payer: { kind: 'custody', id: engineer.id, name: 'engineer' },
      recordedBy: 'engineer',
      items: [],
      images: [],
      canReverse: false,
      canAddImage: true,
    });
    expect(await balance('/custodies/' + engineer.id)).toBe('500.00');
    expect(await balance('/treasuries/' + office)).toBe('4000.00');
    expect(await summary()).toMatchObject({ total: '500.00' });
  });

  it('let the عهدة go negative', async () => {
    await buy(engineer, { amount: '1200.50' }).expect(201);
    expect(await balance('/custodies/' + engineer.id)).toBe('-200.50');
  });

  it('keep catalog lines with the names and prices of that day', async () => {
    const items = [
      { catalogItemId: cement, quantity: '10', lineTotal: '450' },
      { catalogItemId: sand, quantity: '2.5', lineTotal: '50' },
    ];
    const res = await buy(engineer, { items }).expect(201);
    expect(res.body.items).toEqual([
      {
        lineNo: 1,
        catalogItemId: cement,
        name: 'أسمنت',
        unitName: 'شيكارة',
        quantity: '10.00',
        lineTotal: '450.00',
      },
      expect.objectContaining({ lineNo: 2, name: 'رمل', quantity: '2.50' }),
    ]);
    // The amount must be the sum, items belong to materials, and a line can't repeat.
    await buy(engineer, { items, amount: '499' }).expect(422);
    await buy(engineer, { items, typeId: labour }).expect(422);
    await buy(engineer, {
      items: [{ ...items[0], lineTotal: '' }],
    }).expect(422);
    await buy(engineer, { items: [items[0], items[0]], amount: '900' }).expect(
      422,
    );
    await db.catalogItem.update({
      where: { id: sand },
      data: { isActive: false },
    });
    expect((await buy(engineer, { items }).expect(409)).body.error).toBe(
      'ITEM_INACTIVE',
    );
    expect(await db.siteCost.count()).toBe(1);
    expect(await balance('/custodies/' + engineer.id)).toBe('500.00');
  });

  it('use Cairo’s calendar to refuse a future date', async () => {
    await buy(engineer, { spentOn: '2026-12-12', amount: '1' }).expect(201);
    expect(
      (await buy(engineer, { spentOn: '2026-12-13' }).expect(422)).body.error,
    ).toBe('FUTURE_DATE');
  });

  it('refuse other sites, stopped sites and stopped types without moving money', async () => {
    await buy(engineer, { siteId: west }).expect(404);
    await db.expenseType.update({
      where: { id: labour },
      data: { isActive: false },
    });
    expect(
      (await buy(engineer, { typeId: labour }).expect(409)).body.error,
    ).toBe('TYPE_INACTIVE');
    await db.site.update({ where: { id: east }, data: { isActive: false } });
    expect((await buy(engineer).expect(409)).body.error).toBe('SITE_INACTIVE');
    expect(await balance('/custodies/' + engineer.id)).toBe('1000.00');
  });

  it('record a resent form once and refuse its key for another site', async () => {
    const requestKey = randomUUID();
    const first = await buy(engineer, { requestKey }).expect(201);
    const again = await buy(engineer, { requestKey }).expect(201);
    expect(again.body.id).toBe(first.body.id);
    expect(await balance('/custodies/' + engineer.id)).toBe('500.00');
    const changed = await buy(engineer, {
      requestKey,
      description: 'حاجة تانية',
    }).expect(409);
    expect(changed.body.error).toBe('REQUEST_KEY_REUSED');
  });

  it('list only the buyer’s own costs, and offer only their active sites', async () => {
    await buy(engineer).expect(201);
    await record({ payer: { kind: 'custody', id: engineer.id } }).expect(201);
    await record({}).expect(201);
    const own = await call('get', '/direct-purchases', engineer).expect(200);
    expect(own.body.total).toBe(2);
    expect(
      (await call('get', '/direct-purchases', outsider).expect(200)).body.total,
    ).toBe(0);
    const options = await call(
      'get',
      '/direct-purchases/options',
      engineer,
    ).expect(200);
    expect(options.body).toEqual({
      sites: [{ id: east, name: 'الشرق' }],
      types: [{ id: labour, name: 'يوميات عمال' }],
    });
  });
});

describe('site costs', () => {
  it('are recorded by accounting from a treasury or anyone’s عهدة', async () => {
    await record({}).expect(201);
    expect(await balance('/treasuries/' + office)).toBe('3700.00');
    await record({ payer: { kind: 'custody', id: engineer.id } }).expect(201);
    expect(await balance('/custodies/' + engineer.id)).toBe('700.00');
    expect((await record({ amount: '99999' }).expect(409)).body.error).toBe(
      'INSUFFICIENT_TREASURY',
    );
    await record({ payer: { kind: 'custody', id: 9999 } }).expect(404);
    await record({ payer: undefined }).expect(422);
    expect(await db.siteCost.count()).toBe(2);
  });

  it('answer how much was spent, by whom and on what, for any period', async () => {
    await buy(engineer, { amount: '500', spentOn: '2026-11-30' }).expect(201);
    await buy(engineer, { amount: '100' }).expect(201);
    await record({ amount: '250' }).expect(201);
    const all = await summary();
    expect(all).toMatchObject({
      site: { id: east, name: 'الشرق' },
      total: '850.00',
      byPayer: [
        {
          kind: 'custody',
          id: engineer.id,
          name: 'engineer',
          amount: '600.00',
          count: 2,
        },
        {
          kind: 'treasury',
          id: office,
          name: 'المكتب',
          amount: '250.00',
          count: 1,
        },
      ],
      byType: [
        { id: null, name: null, amount: '600.00', count: 2 },
        { id: labour, name: 'يوميات عمال', amount: '250.00', count: 1 },
      ],
    });
    expect((await summary('?from=2026-12-01&to=2026-12-31')).total).toBe(
      '350.00',
    );
    const entries = async (query: string) =>
      (
        await call(
          'get',
          `/site-costs/sites/${east}/entries${query}`,
          accountant,
        ).expect(200)
      ).body;
    expect(
      (await entries('')).items.map(({ amount }: { amount: string }) => amount),
    ).toEqual(['250.00', '100.00', '500.00']);
    expect((await entries(`?payer=custody-${engineer.id}`)).total).toBe(2);
    expect((await entries(`?payer=treasury-${office}`)).total).toBe(1);
    expect((await entries('?from=2026-11-01&to=2026-11-30')).total).toBe(1);
    await call(
      'get',
      `/site-costs/sites/${east}?from=2026-12-31&to=2026-12-01`,
      accountant,
    ).expect(422);
    await call(
      'get',
      `/site-costs/sites/${east}?from=2026-12-31`,
      accountant,
    ).expect(422);
  });

  it('stop counting when the movement is reversed, and stay in the history', async () => {
    const cost = await buy(engineer).expect(201);
    await reverse(cost.body.movementId).expect(201);
    expect(await balance('/custodies/' + engineer.id)).toBe('1000.00');
    expect(await summary()).toMatchObject({
      total: '0.00',
      byPayer: [],
      byType: [],
    });
    const log = await call(
      'get',
      `/site-costs/sites/${east}/entries`,
      accountant,
    ).expect(200);
    expect(log.body.items).toHaveLength(1);
    expect(log.body.items[0]).toMatchObject({
      canReverse: false,
      canAddImage: false,
    });
    expect(log.body.items[0].reversedById).not.toBeNull();
  });

  it('are named in the payer’s cash log', async () => {
    await buy(engineer).expect(201);
    await record({}).expect(201);
    const log = async (path: string) =>
      (await call('get', path + '/movements', accountant).expect(200)).body
        .items[0];
    expect(await log('/custodies/' + engineer.id)).toMatchObject({
      type: 'SITE_COST',
      note: 'أسمنت من مخزن النور',
      to: null,
      siteCost: { siteName: 'الشرق', typeName: null },
    });
    expect((await log('/treasuries/' + office)).siteCost).toEqual({
      siteName: 'الشرق',
      typeName: 'يوميات عمال',
    });
  });

  it('follow the viewer’s site scope', async () => {
    await buy(engineer).expect(201);
    await record({ siteId: west, amount: '70' }).expect(201);
    const sites = await call('get', '/site-costs/sites', manager).expect(200);
    expect(sites.body).toMatchObject({ total: 1, amount: '500.00' });
    expect(sites.body.items).toEqual([
      { id: east, name: 'الشرق', isActive: true, amount: '500.00' },
    ]);
    for (const suffix of ['', '/entries'])
      await call('get', `/site-costs/sites/${west}${suffix}`, manager).expect(
        404,
      );
    const all = await call(
      'get',
      '/site-costs/sites?search=' + encodeURIComponent('الغ'),
      accountant,
    ).expect(200);
    expect(all.body).toMatchObject({ total: 1, amount: '570.00' });
    expect(all.body.items[0].id).toBe(west);
  });

  it('show priced requests beside the total only to price viewers', async () => {
    expect((await summary()).orders).toBeNull();
    const viewer = await login(
      'prices',
      ['siteCosts.view', 'requests.viewPrices'],
      'ALL',
    );
    expect((await summary('', viewer)).orders).toEqual({
      amount: '0',
      fee: '0',
    });
  });

  it('can’t be stored in an impossible shape', async () => {
    await expect(
      db.cashMovement.create({
        data: {
          type: 'SITE_COST',
          amount: '5',
          fromTreasuryId: office,
          toCustodianId: engineer.id,
          note: '',
          createdAt: now,
          requestKey: randomUUID(),
          actorId: accountant.id,
          actorName: 'x',
        },
      }),
    ).rejects.toThrow();
  });
});

describe('invoice photos', () => {
  const attach = (path: string, user: Account) =>
    call('post', path, user).attach('file', photo, 'invoice.png');
  it('are attached by the buyer or accounting, up to five', async () => {
    const { id } = (await buy(engineer).expect(201)).body;
    const path = `/direct-purchases/${id}/images`;
    const first = await attach(path, engineer).expect(201);
    expect(first.body.images).toHaveLength(1);
    await api.get(first.body.images[0].displayUrl).expect(200);
    await attach(path, outsider).expect(404);
    await attach(`/site-costs/${id}/images`, accountant).expect(201);
    for (let n = 3; n <= 5; n++) await attach(path, engineer).expect(201);
    expect((await attach(path, engineer).expect(409)).body.error).toBe(
      'IMAGE_LIMIT',
    );
    expect(await readdir(join(root, 'site-costs', String(id)))).toHaveLength(
      10,
    );
    await call('post', path, engineer)
      .attach('file', Buffer.from('not an image'), 'x.png')
      .expect(422);
  });
});

describe('expense types', () => {
  it('are created, renamed, stopped, and deleted only while unused', async () => {
    const admin = await login(
      'admin',
      ['expenseTypes.create', 'expenseTypes.edit', 'expenseTypes.delete'],
      'ALL',
    );
    const made = await call('post', '/expense-types', admin, {
      name: 'نقل',
    }).expect(201);
    await call('post', '/expense-types', admin, { name: 'نقل' }).expect(409);
    await call('patch', '/expense-types/' + made.body.id, admin, {
      name: 'نقل ومشال',
    }).expect(200);
    await call(
      'post',
      `/expense-types/${made.body.id}/deactivate`,
      admin,
    ).expect(200);
    const list = await call('get', '/expense-types', admin).expect(200);
    expect(
      list.body.items.map(
        (row: { name: string; isActive: boolean }) =>
          row.name + ':' + row.isActive,
      ),
    ).toEqual(['نقل ومشال:false', 'يوميات عمال:true']);
    await record({}).expect(201);
    expect(
      (await call('delete', '/expense-types/' + labour, admin).expect(409)).body
        .error,
    ).toBe('TYPE_IN_USE');
    await call('delete', '/expense-types/' + made.body.id, admin).expect(200);
  });
});
