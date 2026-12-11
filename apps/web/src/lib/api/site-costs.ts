import type { CashParty, Person } from './cash.js';
import type { NamedRecord } from './catalog.js';
import { api } from './client.js';
import { allRecords, recordPath, type RecordPage } from './records.js';

interface Named {
  id: number;
  name: string;
}
export interface CostImage {
  id: number;
  width: number;
  height: number;
  thumbUrl: string;
  displayUrl: string;
}
export interface SiteCost {
  id: number;
  movementId: number;
  site: Named;
  /** Null is materials, a direct purchase. */
  type: Named | null;
  description: string;
  spentOn: string;
  recordedAt: string;
  recordedBy: string;
  amount: string;
  payer: CashParty;
  items: {
    lineNo: number;
    catalogItemId: number;
    name: string;
    unitName: string;
    quantity: string;
    lineTotal: string;
  }[];
  images: CostImage[];
  reversedById: number | null;
  canReverse: boolean;
  canAddImage: boolean;
}
export interface CostOptions {
  sites: Named[];
  types: Named[];
}
export interface SiteTotal extends Named {
  isActive: boolean;
  amount: string;
}
interface Share {
  amount: string;
  count: number;
}
export interface SiteSummary {
  site: Named & { isActive: boolean };
  total: string;
  byPayer: (CashParty & Share)[];
  byType: ({ id: number | null; name: string | null } & Share)[];
  orders: { amount: string; fee: string } | null;
}
export interface CostPeriod {
  from: string;
  to: string;
}
/** `own` is the signed-in buyer's screen. `site` is accounting's. They use separate grants. */
export type CostScope = 'own' | 'site';
const root = { own: '/direct-purchases', site: '/site-costs' };

export const costsKey = ['site-costs'] as const;
export const costsApi = {
  own: (page: number, signal: AbortSignal) =>
    api<RecordPage<SiteCost>>(recordPath(root.own, { page }), { signal }),
  options: (scope: CostScope, signal: AbortSignal) =>
    api<CostOptions>(root[scope] + '/options', { signal }),
  people: (search: string, signal: AbortSignal) =>
    api<RecordPage<Person>>(
      recordPath(root.site + '/people', { search, pageSize: 10 }),
      { signal },
    ),
  create: (scope: CostScope, body: object) =>
    api<SiteCost>(root[scope], { method: 'POST', body }),
  addPhoto: (scope: CostScope, id: number, file: File) => {
    const body = new FormData();
    body.append('file', file);
    return api<SiteCost>(`${root[scope]}/${id}/images`, {
      method: 'POST',
      body,
    });
  },
  sites: (search: string, page: number, signal: AbortSignal) =>
    api<RecordPage<SiteTotal> & { amount: string }>(
      recordPath(root.site + '/sites', { search, page }),
      { signal },
    ),
  summary: (siteId: number, period: CostPeriod, signal: AbortSignal) =>
    api<SiteSummary>(
      recordPath(root.site + '/sites/' + siteId, { ...period }),
      { signal },
    ),
  entries: (
    siteId: number,
    filters: CostPeriod & { payer?: string; page: number },
    signal: AbortSignal,
  ) =>
    api<RecordPage<SiteCost>>(
      recordPath(root.site + '/sites/' + siteId + '/entries', { ...filters }),
      { signal },
    ),
};

export const expenseTypesApi = {
  list: (signal: AbortSignal) =>
    allRecords<NamedRecord>('/expense-types', signal),
  create: (body: { name: string }) =>
    api('/expense-types', { method: 'POST', body }),
  edit: (id: number, body: { name: string } | { isActive: true }) =>
    api('/expense-types/' + id, { method: 'PATCH', body }),
  deactivate: (id: number) =>
    api('/expense-types/' + id + '/deactivate', { method: 'POST' }),
  remove: (id: number) => api('/expense-types/' + id, { method: 'DELETE' }),
};
