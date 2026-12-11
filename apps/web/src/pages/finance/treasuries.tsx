import { cashUi as copy } from '@purchasing-plus/shared/i18n/ar';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Plus, Vault } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';

import { SectionTrail } from '../../app/section-trail.js';
import { useCan } from '../../app/session.js';
import {
  InlineError,
  LoadRecord,
} from '../../components/shared/record-feedback.js';
import { Button } from '../../components/ui/button.js';
import { useConfirm } from '../../components/ui/dialogs.js';
import { EmptyState } from '../../components/ui/states.js';
import { ActiveStatus } from '../../features/admin/labels.js';
import { Figure, Money } from '../../features/cash/balance.js';
import {
  MoveDialog,
  TreasuryDialog,
  type MoveType,
} from '../../features/cash/forms.js';
import { MovementLog } from '../../features/cash/movements.js';
import {
  cashApi,
  cashKey,
  invalidateCash,
  type Treasury,
} from '../../lib/api/cash.js';

const path = '/finance/treasuries';

export function TreasuriesPage() {
  const canManage = useCan('treasuries.manage');
  const [adding, setAdding] = useState(false);
  const query = useQuery({
    queryKey: [...cashKey, 'treasuries'],
    queryFn: ({ signal }) => cashApi.treasuries(signal),
  });
  return (
    <div className="mx-auto grid max-w-5xl gap-4">
      <SectionTrail path={path} />
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-title sm:text-title-wide">{copy.treasuries}</h1>
        {canManage && (
          <Button onClick={() => setAdding(true)}>
            <Plus size={20} strokeWidth={1.75} aria-hidden="true" />
            {copy.addTreasury}
          </Button>
        )}
      </header>
      <LoadRecord query={query}>
        {({ items, total }) =>
          items.length ? (
            <>
              <Figure label={copy.totalInTreasuries} value={total} />
              <ul className="divide-y divide-seam rounded-panel border border-seam bg-paper">
                {items.map((treasury) => (
                  <li key={treasury.id}>
                    <Link
                      to={path + '/' + treasury.id}
                      className="flex min-h-target items-center gap-3 p-3 transition-colors hover:bg-plaster sm:p-4"
                    >
                      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                        <bdi className="text-subtitle wrap-anywhere">
                          {treasury.name}
                        </bdi>
                        {!treasury.isActive && <ActiveStatus active={false} />}
                      </span>
                      <span className="shrink-0 font-bold">
                        <Money value={treasury.balance} />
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
            </>
          ) : (
            <div className="rounded-panel border border-seam bg-paper">
              <EmptyState
                title={copy.noTreasuries}
                icon={<Vault size={24} strokeWidth={1.75} />}
              />
            </div>
          )
        }
      </LoadRecord>
      {adding && <TreasuryDialog onClose={() => setAdding(false)} />}
    </div>
  );
}

function TreasuryActions({ treasury }: { treasury: Treasury }) {
  const canMove = useCan('treasuries.move');
  const canManage = useCan('treasuries.manage');
  const client = useQueryClient();
  const confirm = useConfirm();
  const [moving, setMoving] = useState<MoveType>();
  const [editing, setEditing] = useState(false);
  const activation = useMutation({
    mutationFn: (isActive: boolean) =>
      cashApi.editTreasury(treasury.id, { isActive }),
    onSuccess: () => invalidateCash(client),
  });
  async function toggle() {
    if (
      !treasury.isActive ||
      (await confirm({
        title: copy.stopTitle,
        description: copy.stopDetail,
        confirmLabel: copy.stop,
        tone: 'danger',
      }))
    )
      activation.mutate(!treasury.isActive);
  }
  if (!canMove && !canManage) return null;
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {canMove && treasury.isActive && (
          <>
            <Button onClick={() => setMoving('DEPOSIT')}>{copy.deposit}</Button>
            <Button variant="secondary" onClick={() => setMoving('WITHDRAWAL')}>
              {copy.withdraw}
            </Button>
            <Button variant="secondary" onClick={() => setMoving('TRANSFER')}>
              {copy.transfer}
            </Button>
          </>
        )}
        {canManage && (
          <>
            <Button variant="ghost" onClick={() => setEditing(true)}>
              {copy.editTreasury}
            </Button>
            <Button
              variant="ghost"
              loading={activation.isPending}
              onClick={() => void toggle()}
            >
              {treasury.isActive ? copy.stop : copy.restart}
            </Button>
          </>
        )}
      </div>
      <InlineError error={activation.error} />
      {moving && (
        <MoveDialog
          type={moving}
          treasury={treasury}
          onClose={() => setMoving(undefined)}
        />
      )}
      {editing && (
        <TreasuryDialog treasury={treasury} onClose={() => setEditing(false)} />
      )}
    </>
  );
}

export function TreasuryPage() {
  const id = Number(useParams().treasuryId);
  const query = useQuery({
    queryKey: [...cashKey, 'treasury', id],
    queryFn: ({ signal }) => cashApi.treasury(id, signal),
  });
  return (
    <div key={id} className="mx-auto grid max-w-5xl gap-4">
      <SectionTrail path={path} leaf={query.data?.name} />
      <LoadRecord query={query}>
        {(treasury) => (
          <>
            <header className="flex flex-wrap items-center gap-2">
              <h1 className="text-title wrap-anywhere sm:text-title-wide">
                <bdi>{treasury.name}</bdi>
              </h1>
              {!treasury.isActive && <ActiveStatus active={false} />}
            </header>
            <Figure label={copy.balance} value={treasury.balance} />
            <TreasuryActions treasury={treasury} />
            <MovementLog account={{ kind: 'treasury', id }} ownerId={id} />
          </>
        )}
      </LoadRecord>
    </div>
  );
}
