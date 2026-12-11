import { formatNumber, siteCostPeriod } from '@purchasing-plus/shared';
import { costUi as copy } from '@purchasing-plus/shared/i18n/ar';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronRight, MapPin, Plus } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { Link, useParams } from 'react-router';

import { SectionTrail } from '../../app/section-trail.js';
import { useCan } from '../../app/session.js';
import { Pagination } from '../../components/shared/pagination.js';
import { LoadRecord } from '../../components/shared/record-feedback.js';
import { Button } from '../../components/ui/button.js';
import { Field, Input } from '../../components/ui/field.js';
import { EmptyState } from '../../components/ui/states.js';
import { ActiveStatus } from '../../features/admin/labels.js';
import { Figure, Money } from '../../features/cash/balance.js';
import { SiteCostDialog } from '../../features/costs/form.js';
import { CostLog } from '../../features/costs/log.js';
import {
  costsApi,
  costsKey,
  type CostPeriod,
  type SiteSummary,
} from '../../lib/api/site-costs.js';

const path = '/sites/costs';

export function SiteCostsPage() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const q = useDeferredValue(search.trim());
  const query = useQuery({
    queryKey: [...costsKey, 'sites', q, page],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => costsApi.sites(q, page, signal),
  });
  return (
    <div className="mx-auto grid max-w-5xl gap-4">
      <SectionTrail path={path} />
      <h1 className="text-title sm:text-title-wide">{copy.costs}</h1>
      <LoadRecord query={query}>
        {(result) => (
          <>
            <Figure label={copy.grandTotal} value={result.amount} />
            <Field label={copy.searchSite}>
              {(props) => (
                <Input
                  {...props}
                  type="search"
                  maxLength={200}
                  value={search}
                  onChange={(event) => {
                    setPage(1);
                    setSearch(event.currentTarget.value);
                  }}
                />
              )}
            </Field>
            {result.items.length ? (
              <>
                <ul className="divide-y divide-seam rounded-panel border border-seam bg-paper">
                  {result.items.map((site) => (
                    <li key={site.id}>
                      <Link
                        to={path + '/' + site.id}
                        className="flex min-h-target items-center gap-3 p-3 transition-colors hover:bg-plaster sm:p-4"
                      >
                        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                          <bdi className="text-subtitle wrap-anywhere">
                            {site.name}
                          </bdi>
                          {!site.isActive && <ActiveStatus active={false} />}
                        </span>
                        <span className="shrink-0 font-bold">
                          <Money value={site.amount} />
                        </span>
                        <ChevronRight
                          size={20}
                          className="rtl-mirror shrink-0 text-concrete"
                          aria-hidden="true"
                        />
                      </Link>
                    </li>
                  ))}
                </ul>
                <Pagination {...result} onPageChange={setPage} />
              </>
            ) : (
              <div className="rounded-panel border border-seam bg-paper">
                <EmptyState
                  title={q ? copy.noSiteMatches : copy.noSites}
                  icon={<MapPin size={24} strokeWidth={1.75} />}
                />
              </div>
            )}
          </>
        )}
      </LoadRecord>
    </div>
  );
}

function Breakdown({
  summary,
  payer,
  onPayer,
}: {
  summary: SiteSummary;
  payer?: string;
  onPayer: (payer?: string) => void;
}) {
  if (!summary.byPayer.length) return null;
  return (
    <div className="grid items-start gap-4 sm:grid-cols-2">
      <section aria-labelledby="by-payer" className="grid gap-2">
        <h2 id="by-payer" className="text-section">
          {copy.byPayer}
        </h2>
        <ul className="divide-y divide-seam rounded-panel border border-seam bg-paper">
          {summary.byPayer.map((row) => {
            const value = `${row.kind}-${row.id}`;
            const selected = value === payer;
            const name =
              row.kind === 'custody'
                ? copy.fromCustody(row.name)
                : copy.fromTreasury(row.name);
            return (
              <li key={value}>
                <button
                  type="button"
                  aria-pressed={selected}
                  title={selected ? copy.showAll : copy.showOnly(row.name)}
                  className="flex min-h-target w-full items-center justify-between gap-3 p-3 text-start hover:bg-plaster aria-pressed:bg-ppr-wash aria-pressed:text-ppr-deep"
                  onClick={() => onPayer(selected ? undefined : value)}
                >
                  <span className="min-w-0">
                    <span className="block font-semibold wrap-anywhere">
                      {name}
                    </span>
                    <span className="block text-small">
                      {copy.operations(formatNumber(row.count))}
                    </span>
                  </span>
                  <strong className="shrink-0">
                    <Money value={row.amount} />
                  </strong>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      <section aria-labelledby="by-type" className="grid gap-2">
        <h2 id="by-type" className="text-section">
          {copy.byType}
        </h2>
        <ul className="divide-y divide-seam rounded-panel border border-seam bg-paper">
          {summary.byType.map((row) => (
            <li
              key={row.id ?? 'materials'}
              className="flex min-h-target items-center justify-between gap-3 p-3"
            >
              <span className="min-w-0">
                <span className="block font-semibold wrap-anywhere">
                  {row.name ?? copy.materials}
                </span>
                <span className="block text-small">
                  {copy.operations(formatNumber(row.count))}
                </span>
              </span>
              <strong className="shrink-0">
                <Money value={row.amount} />
              </strong>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

const always: CostPeriod = { from: '', to: '' };
export function SiteCostPage() {
  const siteId = Number(useParams().siteId);
  const canRecord = useCan('siteCosts.record');
  const [draft, setDraft] = useState(always);
  const [payer, setPayer] = useState<string>();
  const [page, setPage] = useState(1);
  const [recording, setRecording] = useState(false);
  // Half-typed dates keep the last complete period on screen.
  const invalid = Boolean(
    draft.from &&
    draft.to &&
    !siteCostPeriod.safeParse({ from: draft.from, to: draft.to }).success,
  );
  const period = draft.from && draft.to && !invalid ? draft : always;
  const summary = useQuery({
    queryKey: [...costsKey, 'summary', siteId, period],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => costsApi.summary(siteId, period, signal),
  });
  const entries = useQuery({
    queryKey: [...costsKey, 'entries', siteId, period, payer, page],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      costsApi.entries(siteId, { ...period, payer, page }, signal),
  });
  function changeDate(field: keyof CostPeriod, value: string) {
    setPage(1);
    setDraft({ ...draft, [field]: value });
  }
  const date = (field: keyof CostPeriod) => (
    <Field
      label={copy[field]}
      error={invalid && field === 'to' ? copy.invalid.period : undefined}
    >
      {(props) => (
        <Input
          {...props}
          type="date"
          dir="ltr"
          value={draft[field]}
          onChange={(event) => changeDate(field, event.currentTarget.value)}
        />
      )}
    </Field>
  );
  return (
    <div className="mx-auto grid max-w-5xl gap-4">
      <SectionTrail path={path} leaf={summary.data?.site.name} />
      <LoadRecord query={summary}>
        {(data) => (
          <>
            <header className="flex flex-wrap items-center justify-between gap-2">
              <h1 className="flex flex-wrap items-center gap-2 text-title wrap-anywhere sm:text-title-wide">
                <bdi>{data.site.name}</bdi>
                {!data.site.isActive && <ActiveStatus active={false} />}
              </h1>
              {canRecord && data.site.isActive && (
                <Button onClick={() => setRecording(true)}>
                  <Plus size={20} strokeWidth={1.75} aria-hidden="true" />
                  {copy.recordForSite}
                </Button>
              )}
            </header>
            <div className="grid grid-cols-2 items-start gap-3 rounded-panel border border-seam bg-paper p-3 sm:p-4">
              {date('from')}
              {date('to')}
              {(draft.from || draft.to) && (
                <Button
                  variant="ghost"
                  className="col-span-2 justify-self-start"
                  onClick={() => {
                    setPage(1);
                    setDraft(always);
                  }}
                >
                  {copy.allDates}
                </Button>
              )}
            </div>
            <Figure label={copy.total} value={data.total} />
            {data.orders && (
              <div className="rounded-panel border border-dashed border-seam p-4 text-small">
                <p>
                  {copy.orders}:{' '}
                  <strong>
                    <Money value={data.orders.amount} />
                  </strong>
                  {' · '}
                  {copy.ordersFee}:{' '}
                  <strong>
                    <Money value={data.orders.fee} />
                  </strong>
                </p>
                <p className="text-concrete">{copy.ordersHint}</p>
              </div>
            )}
            <Breakdown
              summary={data}
              payer={payer}
              onPayer={(value) => {
                setPage(1);
                setPayer(value);
              }}
            />
          </>
        )}
      </LoadRecord>
      <section aria-labelledby="cost-history" className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="cost-history" className="text-section">
            {copy.history}
          </h2>
          {payer && (
            <Button variant="ghost" onClick={() => setPayer(undefined)}>
              {copy.showAll}
            </Button>
          )}
        </div>
        <LoadRecord query={entries}>
          {(result) => (
            <CostLog
              page={result}
              scope="site"
              filtered={Boolean(payer || period.from)}
              onPageChange={setPage}
            />
          )}
        </LoadRecord>
      </section>
      {recording && (
        <SiteCostDialog
          scope="site"
          siteId={siteId}
          onClose={() => setRecording(false)}
        />
      )}
    </div>
  );
}
