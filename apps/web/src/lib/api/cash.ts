import type { CashMovementType } from '@purchasing-plus/shared';
import type { QueryClient } from '@tanstack/react-query';

import { api } from './client.js';
import { recordPath, type RecordPage } from './records.js';

export interface Treasury {
  id: number;
  name: string;
  isActive: boolean;
  balance: string;
}
export interface CashParty {
  kind: 'treasury' | 'custody';
  id: number;
  name: string;
}
export interface CashMovement {
  id: number;
  at: string;
  type: CashMovementType;
  amount: string;
  note: string;
  actorName: string;
  from: CashParty | null;
  to: CashParty | null;
  siteCost: { siteName: string; typeName: string | null } | null;
  reversesId: number | null;
  reversedById: number | null;
  canReverse: boolean;
}
export interface Person {
  id: number;
  name: string;
  username: string;
}
export interface CustodyRow {
  id: number;
  name: string;
  isActive: boolean;
  balance: string;
}
export interface Custody {
  person: { id: number; name: string; isActive: boolean };
  balance: string;
}
export type CustodyList = RecordPage<CustodyRow> & {
  held: string;
  owed: string;
};
/** `me` is the signed-in person, who needs no permission to see other people. */
export type CustodyId = number | 'me';
export type CashAccount =
  { kind: 'treasury'; id: number } | { kind: 'custody'; id: CustodyId };

const post = <T>(path: string, body: object) =>
  api<T>(path, { method: 'POST', body });
export const cashKey = ['cash'] as const;
export const cashApi = {
  treasuries: (signal: AbortSignal) =>
    api<{ items: Treasury[]; total: string }>('/treasuries', { signal }),
  treasury: (id: number, signal: AbortSignal) =>
    api<Treasury>('/treasuries/' + id, { signal }),
  addTreasury: (body: {
    name: string;
    openingBalance: string;
    requestKey: string;
  }) => post<Treasury>('/treasuries', body),
  editTreasury: (id: number, body: { name?: string; isActive?: boolean }) =>
    api<Treasury>('/treasuries/' + id, { method: 'PATCH', body }),
  move: (body: object) => post<CashMovement>('/treasuries/movements', body),
  reverse: (id: number, body: { reason: string; requestKey: string }) =>
    post<CashMovement>('/treasuries/movements/' + id + '/reverse', body),
  movements: (account: CashAccount, page: number, signal: AbortSignal) =>
    api<RecordPage<CashMovement>>(
      recordPath(
        (account.kind === 'treasury' ? '/treasuries/' : '/custodies/') +
          account.id +
          '/movements',
        { page },
      ),
      { signal },
    ),
  custodies: (search: string, page: number, signal: AbortSignal) =>
    api<CustodyList>(recordPath('/custodies', { search, page }), { signal }),
  custody: (id: CustodyId, signal: AbortSignal) =>
    api<Custody>('/custodies/' + id, { signal }),
  people: (search: string, signal: AbortSignal) =>
    api<RecordPage<Person>>(
      recordPath('/custodies/people', { search, pageSize: 10 }),
      { signal },
    ),
  handOver: (userId: number, body: object) =>
    post<CashMovement>('/custodies/' + userId + '/handovers', body),
  settle: (userId: number, body: object) =>
    post<CashMovement>('/custodies/' + userId + '/settlements', body),
};
/** Costs and balances change together: every cost moves cash, and a reversal voids the cost. */
export const invalidateCash = (client: QueryClient) =>
  Promise.all([
    client.invalidateQueries({ queryKey: cashKey }),
    client.invalidateQueries({ queryKey: ['site-costs'] }),
  ]);

/** A v4 UUID. `crypto.randomUUID` is missing on plain-HTTP origins, such as a phone on the LAN. */
export function newRequestKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}
