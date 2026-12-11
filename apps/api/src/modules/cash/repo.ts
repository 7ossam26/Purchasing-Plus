import { Prisma, type CashMovementType } from '@prisma/client';

import type { Tx } from '../access/repo.js';

const party = { select: { id: true, name: true } } as const;
const movementInclude = {
  fromTreasury: party,
  toTreasury: party,
  fromCustodian: party,
  toCustodian: party,
  reversedBy: { select: { id: true } },
  siteCost: {
    select: {
      site: { select: { name: true } },
      type: { select: { name: true } },
    },
  },
} satisfies Prisma.CashMovementInclude;
export type MovementRow = Prisma.CashMovementGetPayload<{
  include: typeof movementInclude;
}>;
export interface MovementDraft {
  type: CashMovementType;
  amount: string;
  fromTreasuryId?: number;
  toTreasuryId?: number;
  fromCustodianId?: number;
  toCustodianId?: number;
  reversesId?: number;
  note: string;
}
export type Account = { treasuryId: number } | { custodianId: number };
const touching = (account: Account): Prisma.CashMovementWhereInput =>
  'treasuryId' in account
    ? {
        OR: [
          { fromTreasuryId: account.treasuryId },
          { toTreasuryId: account.treasuryId },
        ],
      }
    : {
        OR: [
          { fromCustodianId: account.custodianId },
          { toCustodianId: account.custodianId },
        ],
      };

/** Money in minus money out for one account, straight from the ledger. */
export async function balanceOf(tx: Tx, account: Account) {
  const sum = async (where: Prisma.CashMovementWhereInput) =>
    (await tx.cashMovement.aggregate({ where, _sum: { amount: true } }))._sum
      .amount ?? new Prisma.Decimal(0);
  const [into, out] =
    'treasuryId' in account
      ? [
          { toTreasuryId: account.treasuryId },
          { fromTreasuryId: account.treasuryId },
        ]
      : [
          { toCustodianId: account.custodianId },
          { fromCustodianId: account.custodianId },
        ];
  const received = await sum(into);
  return received.minus(await sum(out)).toFixed(2);
}

export async function listTreasuries(tx: Tx) {
  const rows = await tx.treasury.findMany({
    orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    select: { id: true, name: true, isActive: true },
  });
  const into = await tx.cashMovement.groupBy({
    by: ['toTreasuryId'],
    _sum: { amount: true },
  });
  const out = await tx.cashMovement.groupBy({
    by: ['fromTreasuryId'],
    _sum: { amount: true },
  });
  const received = new Map(into.map((row) => [row.toTreasuryId, row._sum]));
  const spent = new Map(out.map((row) => [row.fromTreasuryId, row._sum]));
  return rows.map((row) => ({
    ...row,
    balance: new Prisma.Decimal(received.get(row.id)?.amount ?? 0)
      .minus(spent.get(row.id)?.amount ?? 0)
      .toFixed(2),
  }));
}
export function findTreasury(tx: Tx, id: number) {
  return tx.treasury.findUniqueOrThrow({
    where: { id },
    select: { id: true, name: true, isActive: true },
  });
}
export function createTreasury(tx: Tx, name: string) {
  return tx.treasury.create({
    data: { name },
    select: { id: true, name: true, isActive: true },
  });
}
export function updateTreasury(
  tx: Tx,
  id: number,
  data: { name?: string; isActive?: boolean },
) {
  return tx.treasury.update({
    where: { id },
    data,
    select: { id: true, name: true, isActive: true },
  });
}

export async function listMovements(
  tx: Tx,
  account: Account,
  page: number,
  pageSize: number,
) {
  const where = touching(account);
  const items = await tx.cashMovement.findMany({
    where,
    include: movementInclude,
    orderBy: { id: 'desc' },
    skip: (page - 1) * pageSize,
    take: pageSize,
  });
  return {
    items,
    total: await tx.cashMovement.count({ where }),
    page,
    pageSize,
  };
}
export function findMovement(tx: Tx, id: number) {
  return tx.cashMovement.findUniqueOrThrow({
    where: { id },
    include: movementInclude,
  });
}
export function movementByKey(tx: Tx, requestKey: string) {
  return tx.cashMovement.findUnique({
    where: { requestKey },
    include: movementInclude,
  });
}
export function createMovement(
  tx: Tx,
  data: MovementDraft & {
    requestKey: string;
    createdAt: Date;
    actorId: number;
    actorName: string;
  },
) {
  return tx.cashMovement.create({ data, include: movementInclude });
}

export function findPerson(tx: Tx, id: number) {
  return tx.user.findUniqueOrThrow({
    where: { id, isSuperadmin: false },
    select: { id: true, name: true, isActive: true },
  });
}
export async function listPeople(
  tx: Tx,
  {
    search,
    page,
    pageSize,
  }: { search?: string; page: number; pageSize: number },
) {
  const where = {
    isSuperadmin: false,
    isActive: true,
    OR: search
      ? [
          { name: { contains: search, mode: 'insensitive' as const } },
          { username: { contains: search, mode: 'insensitive' as const } },
        ]
      : undefined,
  };
  const items = await tx.user.findMany({
    where,
    select: { id: true, name: true, username: true },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    skip: (page - 1) * pageSize,
    take: pageSize,
  });
  return { items, total: await tx.user.count({ where }), page, pageSize };
}

// Everyone who has ever held a عهدة, with the balance summed from the ledger.
const custodyBalances = Prisma.sql`
  SELECT moves."userId", SUM(moves."amount") AS "balance"
  FROM (
    SELECT "toCustodianId" AS "userId", "amount" FROM "CashMovement"
      WHERE "toCustodianId" IS NOT NULL
    UNION ALL
    SELECT "fromCustodianId", -"amount" FROM "CashMovement"
      WHERE "fromCustodianId" IS NOT NULL
  ) moves
  GROUP BY moves."userId"
`;
export async function listCustodies(
  tx: Tx,
  {
    search,
    page,
    pageSize,
  }: { search?: string; page: number; pageSize: number },
) {
  const pattern = '%' + (search ?? '').replace(/[\\%_]/g, '\\$&') + '%';
  const rows = await tx.$queryRaw<
    {
      id: number;
      name: string;
      isActive: boolean;
      balance: string;
      total: number;
    }[]
  >(Prisma.sql`
    SELECT u."id", u."name", u."isActive",
      ROUND(b."balance", 2)::text AS "balance", COUNT(*) OVER ()::int AS "total"
    FROM (${custodyBalances}) b
    JOIN "User" u ON u."id" = b."userId"
    WHERE u."name" ILIKE ${pattern} OR u."username" ILIKE ${pattern}
    ORDER BY (b."balance" = 0), u."name", u."id"
    LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}
  `);
  return {
    items: rows.map(({ id, name, isActive, balance }) => ({
      id,
      name,
      isActive,
      balance,
    })),
    total: rows[0]?.total ?? 0,
    page,
    pageSize,
  };
}
export async function custodyTotals(tx: Tx) {
  const [totals] = await tx.$queryRaw<{ held: string; owed: string }[]>(
    Prisma.sql`
      SELECT
        ROUND(COALESCE(SUM(b."balance") FILTER (WHERE b."balance" > 0), 0), 2)::text AS "held",
        ROUND(COALESCE(-SUM(b."balance") FILTER (WHERE b."balance" < 0), 0), 2)::text AS "owed"
      FROM (${custodyBalances}) b
    `,
  );
  return totals!;
}
