import { Prisma } from '@prisma/client';

import { siteWhere, type Viewer } from '../../middleware/access.js';
import type { Tx } from '../access/repo.js';

const named = { select: { id: true, name: true } } as const;
const costInclude = {
  site: named,
  type: named,
  items: { orderBy: { lineNo: 'asc' } },
  images: { orderBy: { id: 'asc' } },
  movement: {
    include: {
      fromTreasury: named,
      fromCustodian: named,
      reversedBy: { select: { id: true } },
    },
  },
} satisfies Prisma.SiteCostInclude;
export type CostRow = Prisma.SiteCostGetPayload<{
  include: typeof costInclude;
}>;
export interface Period {
  from?: string;
  to?: string;
}
export interface Payer {
  kind: 'treasury' | 'custody';
  id: number;
}

export function findCost(tx: Tx, id: number) {
  return tx.siteCost.findUniqueOrThrow({ where: { id }, include: costInclude });
}
export function costOfMovement(tx: Tx, movementId: number) {
  return tx.siteCost.findUnique({
    where: { movementId },
    include: costInclude,
  });
}
export function createCost(
  tx: Tx,
  {
    items,
    ...data
  }: {
    movementId: number;
    siteId: number;
    typeId: number | null;
    description: string;
    spentOn: Date;
    items: Prisma.SiteCostItemUncheckedCreateWithoutCostInput[];
  },
) {
  return tx.siteCost.create({
    data: { ...data, items: { create: items } },
    include: costInclude,
  });
}
export async function listCosts(
  tx: Tx,
  {
    siteId,
    payer,
    from,
    to,
    page,
    pageSize,
  }: Period & {
    siteId?: number;
    payer?: Payer;
    page: number;
    pageSize: number;
  },
) {
  const where: Prisma.SiteCostWhereInput = {
    siteId,
    spentOn:
      from && to ? { gte: new Date(from), lte: new Date(to) } : undefined,
    movement: payer
      ? payer.kind === 'custody'
        ? { fromCustodianId: payer.id }
        : { fromTreasuryId: payer.id }
      : undefined,
  };
  const items = await tx.siteCost.findMany({
    where,
    include: costInclude,
    orderBy: [{ spentOn: 'desc' }, { id: 'desc' }],
    skip: (page - 1) * pageSize,
    take: pageSize,
  });
  return { items, total: await tx.siteCost.count({ where }), page, pageSize };
}

// A reversed movement gave the money back, so its cost no longer counts.
const standing = Prisma.sql`
  FROM "SiteCost" c
  JOIN "CashMovement" m ON m."id" = c."movementId"
  LEFT JOIN "CashMovement" undone ON undone."reversesId" = m."id"
`;
const inPeriod = ({ from, to }: Period) =>
  from && to
    ? Prisma.sql`AND c."spentOn" BETWEEN ${from}::date AND ${to}::date`
    : Prisma.empty;

export async function costTotals(tx: Tx, siteId: number, period: Period) {
  const where = Prisma.sql`
    WHERE c."siteId" = ${siteId} AND undone."id" IS NULL ${inPeriod(period)}
  `;
  const byPayer = await tx.$queryRaw<
    {
      kind: 'treasury' | 'custody';
      id: number;
      name: string;
      amount: string;
      count: number;
    }[]
  >(Prisma.sql`
    SELECT CASE WHEN u."id" IS NULL THEN 'treasury' ELSE 'custody' END AS "kind",
      COALESCE(u."id", t."id") AS "id", COALESCE(u."name", t."name") AS "name",
      SUM(m."amount")::text AS "amount", COUNT(*)::int AS "count"
    ${standing}
    LEFT JOIN "User" u ON u."id" = m."fromCustodianId"
    LEFT JOIN "Treasury" t ON t."id" = m."fromTreasuryId"
    ${where}
    GROUP BY u."id", u."name", t."id", t."name"
    ORDER BY SUM(m."amount") DESC, 3
  `);
  const byType = await tx.$queryRaw<
    { id: number | null; name: string | null; amount: string; count: number }[]
  >(Prisma.sql`
    SELECT e."id", e."name", SUM(m."amount")::text AS "amount", COUNT(*)::int AS "count"
    ${standing}
    LEFT JOIN "ExpenseType" e ON e."id" = c."typeId"
    ${where}
    GROUP BY e."id", e."name"
    ORDER BY SUM(m."amount") DESC, 2
  `);
  return { byPayer, byType };
}

export async function siteTotals(
  tx: Tx,
  viewer: Viewer,
  {
    search,
    page,
    pageSize,
  }: { search?: string; page: number; pageSize: number },
) {
  const scope = siteWhere(viewer).siteId;
  const pattern = '%' + (search ?? '').replace(/[\\%_]/g, '\\$&') + '%';
  const totals = Prisma.sql`
    SELECT s."id", s."name", s."isActive", COALESCE(spent."amount", 0) AS "amount"
    FROM "Site" s
    LEFT JOIN (
      SELECT c."siteId", SUM(m."amount") AS "amount" ${standing}
      WHERE undone."id" IS NULL GROUP BY c."siteId"
    ) spent ON spent."siteId" = s."id"
    WHERE ${scope ? Prisma.sql`s."id" = ANY(${scope.in}::int[])` : Prisma.sql`TRUE`}
  `;
  const items = await tx.$queryRaw<
    { id: number; name: string; isActive: boolean; amount: string }[]
  >(Prisma.sql`
    SELECT "id", "name", "isActive", ROUND("amount", 2)::text AS "amount"
    FROM (${totals}) sites WHERE "name" ILIKE ${pattern}
    ORDER BY "isActive" DESC, "name", "id"
    LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}
  `);
  const [sums] = await tx.$queryRaw<{ total: number; amount: string }[]>(
    Prisma.sql`
      SELECT (COUNT(*) FILTER (WHERE "name" ILIKE ${pattern}))::int AS "total",
        ROUND(COALESCE(SUM("amount"), 0), 2)::text AS "amount"
      FROM (${totals}) sites
    `,
  );
  return { items, page, pageSize, ...sums! };
}

export async function options(tx: Tx, viewer: Viewer) {
  return {
    sites: await tx.site.findMany({
      where: { id: siteWhere(viewer).siteId, isActive: true },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
    types: await tx.expenseType.findMany({
      where: { isActive: true },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
  };
}
export function findSite(tx: Tx, id: number) {
  return tx.site.findUniqueOrThrow({
    where: { id },
    select: { id: true, name: true, isActive: true },
  });
}
export function findType(tx: Tx, id: number) {
  return tx.expenseType.findUniqueOrThrow({ where: { id } });
}
export function catalogItems(tx: Tx, ids: number[]) {
  return tx.catalogItem.findMany({
    where: { id: { in: ids }, isActive: true },
    select: { id: true, name: true, unit: { select: { name: true } } },
  });
}
export function addImage(
  tx: Tx,
  data: Prisma.SiteCostImageUncheckedCreateInput,
) {
  return tx.siteCostImage.create({ data });
}

export async function listTypes(
  tx: Tx,
  page: number,
  pageSize: number,
  active?: boolean,
) {
  const where = { isActive: active };
  const items = await tx.expenseType.findMany({
    where,
    orderBy: { name: 'asc' },
    skip: (page - 1) * pageSize,
    take: pageSize,
  });
  return {
    items,
    total: await tx.expenseType.count({ where }),
    page,
    pageSize,
  };
}
export function createType(tx: Tx, name: string) {
  return tx.expenseType.create({ data: { name } });
}
export function updateType(
  tx: Tx,
  id: number,
  data: { name?: string; isActive?: boolean },
) {
  return tx.expenseType.update({ where: { id }, data });
}
export function typeUsage(tx: Tx, id: number) {
  return tx.siteCost.count({ where: { typeId: id } });
}
export function deleteType(tx: Tx, id: number) {
  return tx.expenseType.delete({ where: { id } });
}
