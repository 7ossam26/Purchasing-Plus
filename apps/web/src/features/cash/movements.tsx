import { formatDateTime } from '@purchasing-plus/shared';
import { cashUi as copy, costUi } from '@purchasing-plus/shared/i18n/ar';
import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';

import { Pagination } from '../../components/shared/pagination.js';
import { LoadRecord } from '../../components/shared/record-feedback.js';
import { Button } from '../../components/ui/button.js';
import { Chip } from '../../components/ui/chip.js';
import { EmptyState } from '../../components/ui/states.js';
import {
  cashApi,
  cashKey,
  type CashAccount,
  type CashMovement,
} from '../../lib/api/cash.js';

import { Money } from './balance.js';
import { ReverseDialog } from './forms.js';

/** What happened, worded from the side of the account whose log is open. */
function describe(
  { type, from, to, siteCost, reversesId }: CashMovement,
  side: CashAccount['kind'],
  into: boolean,
) {
  const other = (into ? from : to)?.name ?? '';
  const treasury = side === 'treasury';
  switch (type) {
    case 'TRANSFER':
      return into
        ? copy.types.transferIn(other)
        : copy.types.transferOut(other);
    case 'CUSTODY_HANDOVER':
      return treasury
        ? copy.types.handedOver(other)
        : copy.types.received(other);
    case 'CUSTODY_RETURN':
      return treasury
        ? copy.types.returned(other)
        : copy.types.returnedTo(other);
    case 'CUSTODY_PAYOUT':
      return treasury ? copy.types.paidOut(other) : copy.types.paidFrom(other);
    case 'SITE_COST':
      return copy.types.siteCost(
        siteCost?.typeName ?? costUi.direct,
        siteCost?.siteName ?? '',
      );
    case 'REVERSAL':
      return copy.types.reversal(String(reversesId));
    default:
      return copy.types[type];
  }
}

export function MovementLog({
  account,
  ownerId,
}: {
  account: CashAccount;
  /** The treasury or person whose side of each movement is shown. */
  ownerId: number;
}) {
  const heading = useId();
  const [page, setPage] = useState(1);
  const [reversing, setReversing] = useState<CashMovement>();
  const query = useQuery({
    queryKey: [...cashKey, 'movements', account.kind, account.id, page],
    queryFn: ({ signal }) => cashApi.movements(account, page, signal),
  });
  return (
    <section aria-labelledby={heading} className="grid gap-3">
      <h2 id={heading} className="text-section">
        {copy.movements}
      </h2>
      <LoadRecord query={query}>
        {(result) =>
          result.items.length ? (
            <>
              <ul className="divide-y divide-seam rounded-panel border border-seam bg-paper">
                {result.items.map((movement) => {
                  const into =
                    movement.to?.kind === account.kind &&
                    movement.to.id === ownerId;
                  return (
                    <li
                      key={movement.id}
                      className="flex items-start justify-between gap-3 p-3 sm:p-4"
                    >
                      <div className="grid min-w-0 gap-1">
                        <p className="flex flex-wrap items-center gap-2 font-semibold wrap-anywhere">
                          {describe(movement, account.kind, into)}
                          {movement.reversedById !== null && (
                            <Chip>{copy.reversed}</Chip>
                          )}
                        </p>
                        {movement.note && (
                          <p className="whitespace-pre-line wrap-anywhere">
                            {movement.note}
                          </p>
                        )}
                        <p className="text-small text-concrete">
                          {copy.movementNumber(String(movement.id))} ·{' '}
                          {formatDateTime(movement.at)} ·{' '}
                          {copy.by(movement.actorName)}
                        </p>
                        {movement.canReverse && (
                          <Button
                            variant="ghost"
                            className="-ms-4 justify-self-start text-small text-concrete"
                            onClick={() => setReversing(movement)}
                          >
                            {copy.reverse}
                          </Button>
                        )}
                      </div>
                      <div className="shrink-0 text-end">
                        <p
                          className={
                            'font-bold ' + (into ? 'text-ppr-deep' : 'text-ink')
                          }
                        >
                          <Money value={movement.amount} />
                        </p>
                        <p className="text-small text-concrete">
                          {into ? copy.moneyIn : copy.moneyOut}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <Pagination {...result} onPageChange={setPage} />
            </>
          ) : (
            <div className="rounded-panel border border-seam bg-paper">
              <EmptyState title={copy.noMovements} />
            </div>
          )
        }
      </LoadRecord>
      {reversing && (
        <ReverseDialog
          movementId={reversing.id}
          onClose={() => setReversing(undefined)}
        />
      )}
    </section>
  );
}
