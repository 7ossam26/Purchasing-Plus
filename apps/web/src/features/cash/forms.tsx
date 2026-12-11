import {
  absoluteAmount,
  amountSign,
  createTreasury,
  editTreasury,
  formatMoney,
  handOverCustody,
  moveTreasuryCash,
  reverseCashMovement,
  settleCustody,
} from '@purchasing-plus/shared';
import { ar, cashUi as copy } from '@purchasing-plus/shared/i18n/ar';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useDeferredValue, useState, type ReactNode } from 'react';

import {
  InlineError,
  LoadRecord,
} from '../../components/shared/record-feedback.js';
import { Button } from '../../components/ui/button.js';
import {
  Field,
  Input,
  NumberInput,
  Select,
  Textarea,
} from '../../components/ui/field.js';
import { Modal } from '../../components/ui/modal.js';
import { toast } from '../../components/ui/toast.js';
import {
  cashApi,
  cashKey,
  invalidateCash,
  newRequestKey,
  type Person,
  type Treasury,
} from '../../lib/api/cash.js';

type Parsed<T> =
  | { success: true; data: T }
  | { success: false; error: { issues: { path: PropertyKey[] }[] } };

/**
 * One dialog for every cash form. The request key is created once per opened dialog, so pressing
 * save again after a dropped connection can't move the money twice.
 */
export function CashDialog<Input>({
  title,
  description,
  submitLabel,
  messages,
  parse,
  save,
  success,
  onClose,
  children,
}: {
  title: string;
  description?: string;
  submitLabel: string;
  messages: Record<string, string>;
  parse: (requestKey: string) => Parsed<Input>;
  save: (input: Input) => Promise<unknown>;
  success: string;
  onClose: () => void;
  children: (errors: Record<string, string>) => ReactNode;
}) {
  const client = useQueryClient();
  const [requestKey] = useState(newRequestKey);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const mutation = useMutation({
    mutationFn: save,
    onSuccess: () => {
      toast.success(success);
      void invalidateCash(client);
      onClose();
    },
    // A refusal usually means the balance on screen is old, so fetch the current one.
    onError: () => void invalidateCash(client),
  });
  return (
    <Modal
      open
      title={title}
      description={description}
      dismissible={!mutation.isPending}
      onClose={onClose}
    >
      <form
        noValidate
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (mutation.isPending) return;
          const result = parse(requestKey);
          if (!result.success) {
            mutation.reset();
            setErrors(
              Object.fromEntries(
                result.error.issues.map(({ path }) => {
                  const field = String(path[0]);
                  return [field, messages[field] ?? ar.common.fallbackError];
                }),
              ),
            );
            return;
          }
          setErrors({});
          mutation.mutate(result.data);
        }}
      >
        {children(errors)}
        <InlineError error={mutation.error} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={mutation.isPending}>
            {submitLabel}
          </Button>
          <Button
            variant="secondary"
            disabled={mutation.isPending}
            onClick={onClose}
          >
            {ar.common.cancel}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function AmountField({
  label = copy.amount,
  hint,
  error,
  value,
  onChange,
  focus,
}: {
  label?: string;
  hint?: string;
  error?: string;
  value: string;
  onChange: (value: string) => void;
  focus?: boolean;
}) {
  return (
    <Field label={label} hint={hint} error={error} required>
      {(props) => (
        <NumberInput
          {...props}
          value={value}
          onValueChange={onChange}
          data-initial-focus={focus ? '' : undefined}
        />
      )}
    </Field>
  );
}

export function NoteField({
  label = copy.optionalNote,
  hint,
  required,
  error,
  value,
  onChange,
}: {
  label?: string;
  hint?: string;
  required?: boolean;
  error?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field label={label} hint={hint} required={required} error={error}>
      {(props) => (
        <Textarea
          {...props}
          rows={2}
          maxLength={500}
          value={value}
          onChange={(event) => onChange(event.currentTarget.value)}
        />
      )}
    </Field>
  );
}

export function TreasuryField({
  label,
  error,
  exclude,
  value,
  onChange,
}: {
  label: string;
  error?: string;
  exclude?: number;
  value: string;
  onChange: (value: string) => void;
}) {
  const query = useQuery({
    queryKey: [...cashKey, 'treasuries'],
    queryFn: ({ signal }) => cashApi.treasuries(signal),
  });
  return (
    <LoadRecord query={query}>
      {({ items }) => {
        const choices = items.filter(
          (item) => item.isActive && item.id !== exclude,
        );
        return (
          <Field
            label={label}
            hint={choices.length ? undefined : copy.noActiveTreasuries}
            error={error}
            required
          >
            {(props) => (
              <Select
                {...props}
                value={value}
                onChange={(event) => onChange(event.currentTarget.value)}
              >
                <option value="">{ar.common.choose}</option>
                {choices.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} – {formatMoney(item.balance)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        );
      }}
    </LoadRecord>
  );
}

export function TreasuryDialog({
  treasury,
  onClose,
}: {
  treasury?: Treasury;
  onClose: () => void;
}) {
  const [name, setName] = useState(treasury?.name ?? '');
  const [openingBalance, setOpening] = useState('0');
  const nameField = (error?: string) => (
    <Field label={copy.treasuryName} error={error} required>
      {(props) => (
        <Input
          {...props}
          maxLength={200}
          value={name}
          data-initial-focus
          onChange={(event) => setName(event.currentTarget.value)}
        />
      )}
    </Field>
  );
  if (treasury)
    return (
      <CashDialog
        title={copy.editTreasury}
        submitLabel={ar.common.save}
        messages={{ name: copy.invalidName }}
        parse={() => editTreasury.safeParse({ name })}
        save={(input) => cashApi.editTreasury(treasury.id, input)}
        success={copy.treasurySaved}
        onClose={onClose}
      >
        {(errors) => nameField(errors.name)}
      </CashDialog>
    );
  return (
    <CashDialog
      title={copy.addTreasury}
      submitLabel={ar.common.save}
      messages={{
        name: copy.invalidName,
        openingBalance: copy.invalidOpening,
      }}
      parse={(requestKey) =>
        createTreasury.safeParse({
          name,
          openingBalance: openingBalance || '0',
          requestKey,
        })
      }
      save={cashApi.addTreasury}
      success={copy.treasurySaved}
      onClose={onClose}
    >
      {(errors) => (
        <>
          {nameField(errors.name)}
          <AmountField
            label={copy.openingBalance}
            hint={copy.openingHint}
            error={errors.openingBalance}
            value={openingBalance}
            onChange={setOpening}
          />
        </>
      )}
    </CashDialog>
  );
}

export type MoveType = 'DEPOSIT' | 'WITHDRAWAL' | 'TRANSFER';
const moveCopy = {
  DEPOSIT: { title: copy.deposit, submit: copy.deposit },
  WITHDRAWAL: { title: copy.withdraw, submit: copy.withdraw },
  TRANSFER: { title: copy.transferTitle, submit: copy.transfer },
};
const [externalMove, transferMove] = moveTreasuryCash.options;
export function MoveDialog({
  type,
  treasury,
  onClose,
}: {
  type: MoveType;
  treasury: Treasury;
  onClose: () => void;
}) {
  const [amount, setAmount] = useState('');
  const [toTreasuryId, setTo] = useState('');
  const [note, setNote] = useState('');
  const transfer = type === 'TRANSFER';
  return (
    <CashDialog<object>
      title={moveCopy[type].title}
      description={
        type === 'DEPOSIT'
          ? treasury.name
          : `${treasury.name} – ${copy.available(formatMoney(treasury.balance))}`
      }
      submitLabel={moveCopy[type].submit}
      messages={{
        amount: copy.invalidAmount,
        note: copy.invalidNote,
        toTreasuryId: copy.chooseTreasury,
      }}
      parse={(requestKey) => {
        const input = {
          type,
          treasuryId: treasury.id,
          amount,
          note,
          requestKey,
        };
        // The union reports one issue for both shapes, so check only the shape this form fills.
        return transfer
          ? transferMove.safeParse({
              ...input,
              toTreasuryId: Number(toTreasuryId),
            })
          : externalMove.safeParse(input);
      }}
      save={cashApi.move}
      success={copy.saved}
      onClose={onClose}
    >
      {(errors) => (
        <>
          {transfer && (
            <TreasuryField
              label={copy.toTreasury}
              exclude={treasury.id}
              error={errors.toTreasuryId}
              value={toTreasuryId}
              onChange={setTo}
            />
          )}
          <AmountField
            focus
            error={errors.amount}
            value={amount}
            onChange={setAmount}
          />
          <NoteField
            label={transfer ? copy.optionalNote : copy.note}
            hint={transfer ? undefined : copy.noteHint}
            required={!transfer}
            error={errors.note}
            value={note}
            onChange={setNote}
          />
        </>
      )}
    </CashDialog>
  );
}

export function PersonField({
  search: find,
  error,
  value,
  onChange,
}: {
  /** Each screen asks for people through its own grant. */
  search: (search: string, signal: AbortSignal) => Promise<{ items: Person[] }>;
  error?: string;
  value?: Person;
  onChange: (person: Person) => void;
}) {
  const [search, setSearch] = useState('');
  const q = useDeferredValue(search.trim());
  const people = useQuery({
    queryKey: [...cashKey, 'people', q],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => find(q, signal),
  });
  return (
    <div className="grid gap-2">
      <Field label={copy.searchPerson} error={error} required>
        {(props) => (
          <Input
            {...props}
            type="search"
            maxLength={200}
            value={search}
            data-initial-focus
            onChange={(event) => setSearch(event.currentTarget.value)}
          />
        )}
      </Field>
      {value && (
        <p className="text-small">
          {copy.person}: <bdi className="font-bold">{value.name}</bdi>
        </p>
      )}
      <LoadRecord query={people}>
        {({ items }) =>
          items.length ? (
            <ul
              aria-label={copy.person}
              className="grid max-h-52 gap-1 overflow-y-auto p-1"
            >
              {items.map((person) => (
                <li key={person.id}>
                  <button
                    type="button"
                    aria-pressed={value?.id === person.id}
                    className="flex min-h-target w-full items-center justify-between gap-2 rounded-control border border-seam px-3 py-2 text-start hover:bg-plaster aria-pressed:border-ppr aria-pressed:bg-ppr-wash aria-pressed:font-bold aria-pressed:text-ppr-deep"
                    onClick={() => onChange(person)}
                  >
                    <bdi className="wrap-anywhere">{person.name}</bdi>
                    <bdi dir="ltr" className="text-small">
                      {person.username}
                    </bdi>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-small text-concrete">{copy.noPeople}</p>
          )
        }
      </LoadRecord>
    </div>
  );
}

export function HandOverDialog({
  person: fixed,
  onClose,
}: {
  person?: { id: number; name: string };
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<Person>();
  const [treasuryId, setTreasury] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const person = fixed ?? picked;
  return (
    <CashDialog
      title={fixed ? `${copy.handOver} – ${fixed.name}` : copy.handOver}
      description={copy.handOverDetail}
      submitLabel={copy.handOver}
      messages={{
        amount: copy.invalidAmount,
        treasuryId: copy.chooseTreasury,
        person: copy.choosePerson,
      }}
      parse={(requestKey) => {
        const result = handOverCustody.safeParse({
          treasuryId: Number(treasuryId),
          amount,
          note,
          requestKey,
        });
        if (person) return result;
        const issues = result.success ? [] : result.error.issues;
        return {
          success: false,
          error: { issues: [{ path: ['person'] }, ...issues] },
        };
      }}
      save={(input) => cashApi.handOver(person!.id, input)}
      success={copy.saved}
      onClose={onClose}
    >
      {(errors) => (
        <>
          {!fixed && (
            <PersonField
              search={cashApi.people}
              error={picked ? undefined : errors.person}
              value={picked}
              onChange={setPicked}
            />
          )}
          <TreasuryField
            label={copy.fromTreasury}
            error={errors.treasuryId}
            value={treasuryId}
            onChange={setTreasury}
          />
          <AmountField
            focus={Boolean(fixed)}
            error={errors.amount}
            value={amount}
            onChange={setAmount}
          />
          <NoteField value={note} onChange={setNote} />
        </>
      )}
    </CashDialog>
  );
}

export function SettleDialog({
  person,
  balance,
  onClose,
}: {
  person: { id: number; name: string };
  balance: string;
  onClose: () => void;
}) {
  const [treasuryId, setTreasury] = useState('');
  const [note, setNote] = useState('');
  const held = amountSign(balance) > 0;
  const amount = formatMoney(absoluteAmount(balance));
  return (
    <CashDialog
      title={copy.settle}
      description={
        held
          ? copy.settleHeld(person.name, amount)
          : copy.settleOwed(person.name, amount)
      }
      submitLabel={copy.settle}
      messages={{ treasuryId: copy.chooseTreasury }}
      parse={(requestKey) =>
        settleCustody.safeParse({
          treasuryId: Number(treasuryId),
          balance,
          note,
          requestKey,
        })
      }
      save={(input) => cashApi.settle(person.id, input)}
      success={copy.settleDone}
      onClose={onClose}
    >
      {(errors) => (
        <>
          <TreasuryField
            label={held ? copy.settleInto : copy.settleFrom}
            error={errors.treasuryId}
            value={treasuryId}
            onChange={setTreasury}
          />
          <NoteField value={note} onChange={setNote} />
        </>
      )}
    </CashDialog>
  );
}

export function ReverseDialog({
  movementId,
  onClose,
}: {
  movementId: number;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  return (
    <CashDialog
      title={copy.reverseTitle}
      description={copy.reverseDetail}
      submitLabel={copy.reverse}
      messages={{ reason: copy.invalidReason }}
      parse={(requestKey) =>
        reverseCashMovement.safeParse({ reason, requestKey })
      }
      save={(input) => cashApi.reverse(movementId, input)}
      success={copy.reverseDone}
      onClose={onClose}
    >
      {(errors) => (
        <NoteField
          label={copy.reverseReason}
          required
          error={errors.reason}
          value={reason}
          onChange={setReason}
        />
      )}
    </CashDialog>
  );
}
