import {
  absoluteAmount,
  amountSign,
  formatMoney,
} from '@purchasing-plus/shared';
import { cashUi as copy } from '@purchasing-plus/shared/i18n/ar';

export function Money({ value }: { value: string }) {
  return <bdi className="numeric">{formatMoney(value)}</bdi>;
}

/** Says who owes whom in words, so a negative عهدة never depends on spotting a minus sign. */
export function CustodyBalance({
  balance,
  own = false,
}: {
  balance: string;
  /** Addresses the reader when the عهدة is theirs. */
  own?: boolean;
}) {
  const sign = amountSign(balance);
  const words = own
    ? { held: copy.ownHeld, owed: copy.ownOwed, settled: copy.ownSettled }
    : copy;
  if (sign === 0) return <span className="text-concrete">{words.settled}</span>;
  return (
    <span className={sign < 0 ? 'text-danger-fg' : undefined}>
      {sign < 0 ? words.owed : words.held}{' '}
      <strong>
        <Money value={absoluteAmount(balance)} />
      </strong>
    </span>
  );
}

export function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-panel border border-seam bg-paper p-4">
      <p className="text-small text-concrete">{label}</p>
      <p className="text-section">
        <Money value={value} />
      </p>
    </div>
  );
}
