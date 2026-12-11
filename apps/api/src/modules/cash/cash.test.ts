import { randomUUID } from 'node:crypto';

import { Prisma, type PrismaClient } from '@prisma/client';
import { ar, cashUi } from '@purchasing-plus/shared/i18n/ar';
import type { PermissionKey } from '@purchasing-plus/shared/permissions';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../../app.js';
import { parseEnv } from '../../config/env.js';
import { resetDb, testDatabaseUrl } from '../../test/db.js';
import { makeUser, testPassword } from '../../test/factories.js';
import { bootstrap } from '../access/seed.js';

const env = parseEnv(process.env);
const now = new Date('2026-12-11T09:00:00Z');
const app = createApp({
  databaseUrl: testDatabaseUrl(),
  env,
  clock: () => now,
});
const db: PrismaClient = app.locals.db;
const api = request(app);
const errors = cashUi.errors;
type Account = { id: number; cookie: string };

const accounting: PermissionKey[] = [
  'treasuries.manage',
  'treasuries.move',
  'treasuries.reverse',
  'custodies.handOver',
  'custodies.settle',
];
let accountant: Account, engineer: Account, colleague: Account;

async function session(username: string, password = testPassword) {
  const res = await api
    .post('/api/v1/auth/login')
    .set('Origin', env.PUBLIC_ORIGIN)
    .send({ username, password })
    .expect(204);
  return String(res.headers['set-cookie']![0]).split(';')[0]!;
}
async function login(
  username: string,
  keys: PermissionKey[],
): Promise<Account> {
  const { id } = await makeUser(db, username, keys);
  return { id, cookie: await session(username) };
}
function call(
  method: 'get' | 'post' | 'patch',
  path: string,
  user: Account = accountant,
  body?: object,
) {
  const req = api[method]('/api/v1' + path)
    .set('Origin', env.PUBLIC_ORIGIN)
    .set('Cookie', user.cookie);
  return body ? req.send(body) : req;
}
async function treasury(name: string, openingBalance = '0'): Promise<number> {
  const res = await call('post', '/treasuries', accountant, {
    name,
    openingBalance,
    requestKey: randomUUID(),
  }).expect(201);
  expect(res.body).toMatchObject({ name, isActive: true });
  return res.body.id;
}
const handOver = (
  person: Account,
  treasuryId: number,
  amount: string,
  requestKey: string = randomUUID(),
) =>
  call('post', `/custodies/${person.id}/handovers`, accountant, {
    treasuryId,
    amount,
    requestKey,
  });
const settle = (person: Account, treasuryId: number, balance: string) =>
  call('post', `/custodies/${person.id}/settlements`, accountant, {
    treasuryId,
    balance,
    requestKey: randomUUID(),
  });
const move = (body: object) =>
  call('post', '/treasuries/movements', accountant, {
    requestKey: randomUUID(),
    ...body,
  });
const treasuryBalance = async (id: number) =>
  (await call('get', '/treasuries/' + id).expect(200)).body.balance;
const custodyBalance = async (person: Account) =>
  (await call('get', '/custodies/' + person.id).expect(200)).body.balance;
// Spending from a عهدة arrives with direct purchases. Until then the ledger can only reach a
// negative عهدة by reversing a handover after it was settled.
async function overspend(person: Account, treasuryId: number, amount: string) {
  const handed = await handOver(person, treasuryId, amount).expect(201);
  await settle(person, treasuryId, amount + '.00').expect(201);
  await call(
    'post',
    `/treasuries/movements/${handed.body.id}/reverse`,
    accountant,
    { reason: 'اتسجلت غلط', requestKey: randomUUID() },
  ).expect(201);
}

beforeAll(async () => {
  await resetDb();
  accountant = await login('accountant', accounting);
  engineer = await login('engineer', ['custodies.view']);
  colleague = await login('colleague', ['custodies.view']);
});
// Accounts stay signed in: the login route is rate limited.
beforeEach(async () => {
  await db.$executeRaw(
    Prisma.sql`TRUNCATE TABLE "Treasury", "CashMovement", "SiteCost", "SiteCostItem", "SiteCostImage", "AuditLog"`,
  );
  await db.user.updateMany({ data: { isActive: true } });
});
afterAll(() => db.$disconnect());

describe('treasuries', () => {
  it('opens with a balance and lists every treasury with the company total', async () => {
    const office = await treasury('خزنة المكتب', '1000.50');
    await treasury('خزنة البنك');
    const list = await call('get', '/treasuries').expect(200);
    expect(list.body.total).toBe('1000.50');
    expect(
      list.body.items.map((row: { name: string; balance: string }) => [
        row.name,
        row.balance,
      ]),
    ).toEqual([
      ['خزنة البنك', '0.00'],
      ['خزنة المكتب', '1000.50'],
    ]);
    const log = await call('get', `/treasuries/${office}/movements`).expect(
      200,
    );
    expect(log.body).toMatchObject({ total: 1, page: 1 });
    expect(log.body.items[0]).toMatchObject({
      type: 'OPENING',
      amount: '1000.50',
      from: null,
      to: { kind: 'treasury', id: office, name: 'خزنة المكتب' },
      actorName: 'accountant',
      at: now.toISOString(),
      canReverse: true,
    });
  });

  it('deposits, withdraws and transfers without losing a piastre', async () => {
    const office = await treasury('المكتب', '0.10');
    const bank = await treasury('البنك');
    await move({
      type: 'DEPOSIT',
      treasuryId: office,
      amount: '0.20',
      note: 'دفعة من العميل',
    }).expect(201);
    expect(await treasuryBalance(office)).toBe('0.30');
    await move({
      type: 'TRANSFER',
      treasuryId: office,
      toTreasuryId: bank,
      amount: '0.10',
    }).expect(201);
    await move({
      type: 'WITHDRAWAL',
      treasuryId: office,
      amount: '0.20',
      note: 'مصاريف مكتب',
    }).expect(201);
    expect(await treasuryBalance(office)).toBe('0.00');
    expect(await treasuryBalance(bank)).toBe('0.10');
    expect((await call('get', '/treasuries').expect(200)).body.total).toBe(
      '0.10',
    );
  });

  it('never lets a treasury go below zero', async () => {
    const office = await treasury('المكتب', '100');
    const bank = await treasury('البنك');
    const outgoing = [
      move({
        type: 'WITHDRAWAL',
        treasuryId: office,
        amount: '100.01',
        note: 'سحب',
      }),
      move({
        type: 'TRANSFER',
        treasuryId: office,
        toTreasuryId: bank,
        amount: '100.01',
      }),
      handOver(engineer, office, '100.01'),
    ];
    for (const attempt of outgoing)
      expect((await attempt.expect(409)).body).toMatchObject({
        error: 'INSUFFICIENT_TREASURY',
        message: errors.insufficient,
      });
    expect(await treasuryBalance(office)).toBe('100.00');
    expect(await db.cashMovement.count()).toBe(1);
  });

  it('lets only one of two simultaneous withdrawals spend the same money', async () => {
    const office = await treasury('المكتب', '100');
    const results = await Promise.all(
      [1, 2].map(() =>
        move({
          type: 'WITHDRAWAL',
          treasuryId: office,
          amount: '80',
          note: 'سحب',
        }),
      ),
    );
    expect(results.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await treasuryBalance(office)).toBe('20.00');
  });

  it('stops only an empty treasury, and refuses movements while it is stopped', async () => {
    const office = await treasury('المكتب', '50');
    const bank = await treasury('البنك');
    const stop = (id: number) =>
      call('patch', '/treasuries/' + id, accountant, { isActive: false });
    expect((await stop(office).expect(409)).body.error).toBe(
      'TREASURY_NOT_EMPTY',
    );
    await stop(bank).expect(200);
    const transfer = {
      type: 'TRANSFER',
      treasuryId: office,
      toTreasuryId: bank,
      amount: '10',
    };
    expect((await move(transfer).expect(409)).body.error).toBe(
      'TREASURY_INACTIVE',
    );
    await call('patch', '/treasuries/' + bank, accountant, {
      isActive: true,
      name: 'بنك مصر',
    }).expect(200);
    await move(transfer).expect(201);
    expect(await treasuryBalance(bank)).toBe('10.00');
  });

  it('rejects invalid input, duplicate names and unknown treasuries', async () => {
    const office = await treasury('المكتب', '50');
    await call('post', '/treasuries', accountant, {
      name: 'المكتب',
      requestKey: randomUUID(),
    }).expect(409);
    await move({
      type: 'DEPOSIT',
      treasuryId: office,
      amount: '0',
      note: 'x',
    }).expect(422);
    await move({
      type: 'WITHDRAWAL',
      treasuryId: office,
      amount: '5',
      note: '',
    }).expect(422);
    await move({
      type: 'DEPOSIT',
      treasuryId: 999,
      amount: '5',
      note: 'x',
    }).expect(404);
    await call('get', '/treasuries/999').expect(404);
    await call('get', '/treasuries/999/movements').expect(404);
    expect(await db.cashMovement.count()).toBe(1);
  });
});

describe('repeated and corrected movements', () => {
  it('records a resent form once, and refuses its key for different details', async () => {
    const office = await treasury('المكتب', '100');
    const key = randomUUID();
    const first = await handOver(engineer, office, '100', key).expect(201);
    // The first attempt emptied the treasury, so a blind retry would fail or pay twice.
    const second = await handOver(engineer, office, '100', key).expect(201);
    expect(second.body.id).toBe(first.body.id);
    expect(await custodyBalance(engineer)).toBe('100.00');
    for (const changed of [
      handOver(engineer, office, '90', key),
      handOver(colleague, office, '100', key),
    ])
      expect((await changed.expect(409)).body.error).toBe('REQUEST_KEY_REUSED');
  });

  it('reverses a movement once with a new row and keeps the original', async () => {
    const office = await treasury('المكتب', '100');
    const handed = await handOver(engineer, office, '60').expect(201);
    const reverse = (id: number) =>
      call('post', `/treasuries/movements/${id}/reverse`, accountant, {
        reason: 'الشخص غلط',
        requestKey: randomUUID(),
      });
    const reversal = await reverse(handed.body.id).expect(201);
    expect(reversal.body).toMatchObject({
      type: 'REVERSAL',
      amount: '60.00',
      from: { kind: 'custody', id: engineer.id },
      to: { kind: 'treasury', id: office },
      reversesId: handed.body.id,
      note: 'الشخص غلط',
      canReverse: false,
    });
    expect(await treasuryBalance(office)).toBe('100.00');
    expect(await custodyBalance(engineer)).toBe('0.00');
    expect((await reverse(handed.body.id).expect(409)).body.error).toBe(
      'ALREADY_REVERSED',
    );
    expect((await reverse(reversal.body.id).expect(409)).body.error).toBe(
      'REVERSAL_OF_REVERSAL',
    );
    const log = await call('get', `/treasuries/${office}/movements`).expect(
      200,
    );
    expect(log.body.items[1]).toMatchObject({
      id: handed.body.id,
      reversedById: reversal.body.id,
      canReverse: false,
    });
  });

  it('refuses a reversal that would overdraw the treasury', async () => {
    const office = await treasury('المكتب');
    const deposit = await move({
      type: 'DEPOSIT',
      treasuryId: office,
      amount: '100',
      note: 'دفعة',
    }).expect(201);
    await handOver(engineer, office, '70').expect(201);
    const res = await call(
      'post',
      `/treasuries/movements/${deposit.body.id}/reverse`,
      accountant,
      { reason: 'غلط', requestKey: randomUUID() },
    ).expect(409);
    expect(res.body.error).toBe('INSUFFICIENT_TREASURY');
  });

  it('makes the ledger append-only and shape-checked in the database', async () => {
    const office = await treasury('المكتب', '100');
    const { id } = await db.cashMovement.findFirstOrThrow();
    await expect(
      db.cashMovement.update({ where: { id }, data: { amount: '1' } }),
    ).rejects.toThrow();
    await expect(db.cashMovement.delete({ where: { id } })).rejects.toThrow();
    const row = {
      createdAt: now,
      note: '',
      actorId: accountant.id,
      actorName: 'x',
    };
    for (const bad of [
      { type: 'DEPOSIT', amount: '-1', toTreasuryId: office },
      { type: 'WITHDRAWAL', amount: '1', toTreasuryId: office },
      { type: 'TRANSFER', amount: '1', fromTreasuryId: office },
      {
        type: 'TRANSFER',
        amount: '1',
        fromTreasuryId: office,
        toTreasuryId: office,
      },
      { type: 'CUSTODY_HANDOVER', amount: '1', toCustodianId: engineer.id },
    ] as const)
      await expect(
        db.cashMovement.create({
          data: { ...row, ...bad, requestKey: randomUUID() },
        }),
      ).rejects.toThrow();
    expect(await db.cashMovement.count()).toBe(1);
  });

  it('signs an audit row for each change', async () => {
    const office = await treasury('المكتب', '100');
    await handOver(engineer, office, '40').expect(201);
    const rows = await db.auditLog.findMany({
      where: { entity: { in: ['Treasury', 'CashMovement'] } },
      orderBy: { id: 'asc' },
    });
    expect(rows.map(({ action }) => action)).toEqual([
      'treasury.create',
      'cash.opening',
      'cash.custody_handover',
    ]);
    expect(rows.every(({ actorId }) => actorId === accountant.id)).toBe(true);
  });
});

describe('عهدات', () => {
  it('moves the amount from the chosen treasury to the person', async () => {
    const office = await treasury('المكتب', '1000');
    const bank = await treasury('البنك', '1000');
    await handOver(engineer, office, '300').expect(201);
    await handOver(engineer, bank, '200').expect(201);
    expect(await treasuryBalance(office)).toBe('700.00');
    expect(await treasuryBalance(bank)).toBe('800.00');
    expect(await custodyBalance(engineer)).toBe('500.00');
  });

  it('returns what is left to the chosen treasury and brings the عهدة to zero', async () => {
    const office = await treasury('المكتب', '1000');
    const bank = await treasury('البنك');
    await handOver(engineer, office, '300').expect(201);
    const settled = await settle(engineer, bank, '300.00').expect(201);
    expect(settled.body).toMatchObject({
      type: 'CUSTODY_RETURN',
      amount: '300.00',
    });
    expect(await custodyBalance(engineer)).toBe('0.00');
    expect(await treasuryBalance(bank)).toBe('300.00');
  });

  it('lets a عهدة go negative and pays the difference from a treasury', async () => {
    const office = await treasury('المكتب', '1000');
    await overspend(engineer, office, '250');
    expect(await custodyBalance(engineer)).toBe('-250.00');
    const list = await call('get', '/custodies').expect(200);
    expect(list.body).toMatchObject({ held: '0.00', owed: '250.00', total: 1 });
    const before = await treasuryBalance(office);
    expect(before).toBe('1250.00');
    const paid = await settle(engineer, office, '-250.00').expect(201);
    expect(paid.body).toMatchObject({
      type: 'CUSTODY_PAYOUT',
      amount: '250.00',
    });
    expect(await custodyBalance(engineer)).toBe('0.00');
    expect(await treasuryBalance(office)).toBe('1000.00');
  });

  it('refuses a settlement prepared on an old balance', async () => {
    const office = await treasury('المكتب', '1000');
    await handOver(engineer, office, '300').expect(201);
    await handOver(engineer, office, '50').expect(201);
    expect((await settle(engineer, office, '300.00').expect(409)).body).toEqual(
      expect.objectContaining({ error: 'CUSTODY_BALANCE_CHANGED' }),
    );
    expect((await settle(colleague, office, '10.00').expect(409)).body).toEqual(
      expect.objectContaining({ error: 'CUSTODY_BALANCE_CHANGED' }),
    );
    expect(await custodyBalance(engineer)).toBe('350.00');
  });

  it('refuses a handover to a stopped account but still settles it', async () => {
    const office = await treasury('المكتب', '1000');
    await handOver(engineer, office, '300').expect(201);
    await db.user.update({
      where: { id: engineer.id },
      data: { isActive: false },
    });
    expect((await handOver(engineer, office, '1').expect(409)).body.error).toBe(
      'PERSON_INACTIVE',
    );
    await settle(engineer, office, '300.00').expect(201);
  });

  it('shows people their own عهدة only', async () => {
    const office = await treasury('المكتب', '1000');
    await handOver(engineer, office, '300').expect(201);
    const own = await call('get', '/custodies/me', engineer).expect(200);
    expect(own.body).toEqual({
      person: { id: engineer.id, name: 'engineer', isActive: true },
      balance: '300.00',
    });
    const log = await call('get', '/custodies/me/movements', engineer).expect(
      200,
    );
    expect(log.body.items).toHaveLength(1);
    expect(log.body.items[0].canReverse).toBe(false);
    for (const suffix of ['', '/movements'])
      await call('get', `/custodies/${engineer.id}${suffix}`, colleague).expect(
        404,
      );
    await call('get', '/custodies', engineer).expect(403);
    await call('get', '/treasuries', engineer).expect(403);
    await call('get', '/custodies/me', colleague)
      .expect(200)
      .expect(({ body }) => expect(body.balance).toBe('0.00'));
  });

  it('lists holders by name search with totals, and offers active people for a handover', async () => {
    const office = await treasury('المكتب', '1000');
    await handOver(engineer, office, '300').expect(201);
    await handOver(colleague, office, '20').expect(201);
    const list = await call('get', '/custodies?search=ENGIN').expect(200);
    expect(list.body).toMatchObject({ total: 1, held: '320.00', owed: '0.00' });
    expect(list.body.items).toEqual([
      {
        id: engineer.id,
        name: 'engineer',
        isActive: true,
        balance: '300.00',
      },
    ]);
    expect(
      (await call('get', '/custodies?search=%25').expect(200)).body.items,
    ).toEqual([]);
    await db.user.update({
      where: { id: colleague.id },
      data: { isActive: false },
    });
    const people = await call('get', '/custodies/people').expect(200);
    expect(
      people.body.items.map(({ username }: { username: string }) => username),
    ).toEqual(['accountant', 'engineer']);
  });

  it('keeps support accounts out of the people and names them «الدعم الفني» in the log', async () => {
    await resetDb();
    await bootstrap(db, env);
    const root = await db.user.findFirstOrThrow({
      where: { isSuperadmin: true },
    });
    accountant = {
      id: root.id,
      cookie: await session(env.SUPERADMIN_USERNAME, env.SUPERADMIN_PASSWORD),
    };
    const office = await treasury('المكتب', '10');
    const log = await call('get', `/treasuries/${office}/movements`).expect(
      200,
    );
    expect(log.body.items[0].actorName).toBe(ar.auth.support);
    expect(
      (await call('get', '/custodies/people').expect(200)).body.items,
    ).toEqual([]);
    await handOver(accountant, office, '5').expect(404);
  });
});
