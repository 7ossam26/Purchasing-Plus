import { amountSign } from '@purchasing-plus/shared';
import { cashUi as copy } from '@purchasing-plus/shared/i18n/ar';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronRight, HandCoins, Wallet } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { Link, useParams } from 'react-router';

import { SectionTrail } from '../../app/section-trail.js';
import { useCan } from '../../app/session.js';
import { Pagination } from '../../components/shared/pagination.js';
import { LoadRecord } from '../../components/shared/record-feedback.js';
import { Button } from '../../components/ui/button.js';
import { Chip } from '../../components/ui/chip.js';
import { Field, Input } from '../../components/ui/field.js';
import { EmptyState } from '../../components/ui/states.js';
import { CustodyBalance, Figure } from '../../features/cash/balance.js';
import { HandOverDialog, SettleDialog } from '../../features/cash/forms.js';
import { MovementLog } from '../../features/cash/movements.js';
import {
  cashApi,
  cashKey,
  type Custody,
  type CustodyId,
} from '../../lib/api/cash.js';

const path = '/finance/custodies';

function CustodyActions({ person, balance }: Custody) {
  const canHandOver = useCan('custodies.handOver');
  const canSettle = useCan('custodies.settle');
  const [dialog, setDialog] = useState<'handOver' | 'settle'>();
  const open = amountSign(balance) !== 0;
  return (
    <>
      <div className="flex flex-wrap gap-2 empty:hidden">
        {canHandOver && person.isActive && (
          <Button onClick={() => setDialog('handOver')}>{copy.handOver}</Button>
        )}
        {canSettle && open && (
          <Button variant="secondary" onClick={() => setDialog('settle')}>
            {copy.settle}
          </Button>
        )}
      </div>
      {dialog === 'handOver' && (
        <HandOverDialog person={person} onClose={() => setDialog(undefined)} />
      )}
      {dialog === 'settle' && open && (
        <SettleDialog
          person={person}
          balance={balance}
          onClose={() => setDialog(undefined)}
        />
      )}
    </>
  );
}

function CustodyDetail({ id }: { id: CustodyId }) {
  const own = id === 'me';
  const query = useQuery({
    queryKey: [...cashKey, 'custody', id],
    queryFn: ({ signal }) => cashApi.custody(id, signal),
  });
  return (
    <div className="mx-auto grid max-w-5xl gap-4">
      <SectionTrail
        path={path}
        leaf={own ? undefined : query.data?.person.name}
      />
      <LoadRecord query={query}>
        {({ person, balance }) => (
          <>
            <header className="flex flex-wrap items-center gap-2">
              <h1 className="text-title wrap-anywhere sm:text-title-wide">
                {own ? copy.myCustody : <bdi>{person.name}</bdi>}
              </h1>
              {!person.isActive && <Chip>{copy.stopped}</Chip>}
            </header>
            <p className="rounded-panel border border-seam bg-paper p-4 text-section">
              <CustodyBalance balance={balance} own={own} />
            </p>
            {!own && <CustodyActions person={person} balance={balance} />}
            <MovementLog
              account={{ kind: 'custody', id }}
              ownerId={person.id}
            />
          </>
        )}
      </LoadRecord>
    </div>
  );
}

function CustodyList() {
  const canHandOver = useCan('custodies.handOver');
  const [handingOver, setHandingOver] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const q = useDeferredValue(search.trim());
  const query = useQuery({
    queryKey: [...cashKey, 'custodies', q, page],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => cashApi.custodies(q, page, signal),
  });
  return (
    <div className="mx-auto grid max-w-5xl gap-4">
      <SectionTrail path={path} />
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-title sm:text-title-wide">{copy.custodies}</h1>
        {canHandOver && (
          <Button onClick={() => setHandingOver(true)}>
            <HandCoins size={20} strokeWidth={1.75} aria-hidden="true" />
            {copy.handOver}
          </Button>
        )}
      </header>
      <LoadRecord query={query}>
        {(result) => (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Figure label={copy.heldTotal} value={result.held} />
              <Figure label={copy.owedTotal} value={result.owed} />
            </div>
            <Field label={copy.searchPerson}>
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
                  {result.items.map((person) => (
                    <li key={person.id}>
                      <Link
                        to={path + '/' + person.id}
                        className="flex min-h-target items-center gap-3 p-3 transition-colors hover:bg-plaster sm:p-4"
                      >
                        <span className="grid min-w-0 flex-1 gap-x-4 gap-y-1 sm:flex sm:items-center sm:justify-between">
                          <span className="flex flex-wrap items-center gap-2">
                            <bdi className="text-subtitle wrap-anywhere">
                              {person.name}
                            </bdi>
                            {!person.isActive && <Chip>{copy.stopped}</Chip>}
                          </span>
                          <CustodyBalance balance={person.balance} />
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
                  title={q ? copy.noMatches : copy.noCustodies}
                  icon={<Wallet size={24} strokeWidth={1.75} />}
                />
              </div>
            )}
          </>
        )}
      </LoadRecord>
      {handingOver && <HandOverDialog onClose={() => setHandingOver(false)} />}
    </div>
  );
}

/** Accounting sees everyone. Anyone else lands directly on their own عهدة. */
export function CustodiesPage() {
  return useCan('custodies.viewAll') ? (
    <CustodyList />
  ) : (
    <CustodyDetail id="me" />
  );
}
export function CustodyPage() {
  const id = Number(useParams().userId);
  return <CustodyDetail key={id} id={id} />;
}
