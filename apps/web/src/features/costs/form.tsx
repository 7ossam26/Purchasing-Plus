import {
  cairoToday,
  createDirectPurchase,
  formatNumber,
  recordSiteCost,
  siteCostImageLimit,
} from '@purchasing-plus/shared';
import { ar, costUi as copy } from '@purchasing-plus/shared/i18n/ar';
import { quantity, sumAmounts } from '@purchasing-plus/shared/lifecycle';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useDeferredValue, useState } from 'react';

import { useCan } from '../../app/session.js';
import { LoadRecord } from '../../components/shared/record-feedback.js';
import { Button } from '../../components/ui/button.js';
import { SegmentedChoice } from '../../components/ui/choice.js';
import {
  Field,
  Input,
  NumberInput,
  Select,
} from '../../components/ui/field.js';
import { toastError } from '../../components/ui/toast.js';
import type { Person } from '../../lib/api/cash.js';
import { catalogApi, type CatalogItem } from '../../lib/api/catalog.js';
import {
  costsApi,
  costsKey,
  type CostScope,
} from '../../lib/api/site-costs.js';
import { Money } from '../cash/balance.js';
import {
  AmountField,
  CashDialog,
  NoteField,
  PersonField,
  TreasuryField,
} from '../cash/forms.js';

interface Line {
  catalogItemId: number;
  name: string;
  unitName: string;
  quantity: string;
  lineTotal: string;
}
const materials = 'materials';
const validTotal = ({ lineTotal }: Line) =>
  quantity.safeParse(lineTotal).success;

function ItemPicker({
  chosen,
  onPick,
}: {
  chosen: Set<number>;
  onPick: (item: CatalogItem) => void;
}) {
  const [categoryId, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const q = useDeferredValue(search.trim());
  const categories = useQuery({
    queryKey: ['master-data', 'categories', 'active'],
    queryFn: ({ signal }) => catalogApi.categories(false, signal),
  });
  const results = useQuery({
    queryKey: ['master-data', 'cost-items', categoryId, q],
    enabled: Boolean(categoryId && q),
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      catalogApi.search(Number(categoryId), q, false, 1, signal),
  });
  return (
    <div className="grid gap-3 rounded-control bg-plaster p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={copy.category}>
          {(props) => (
            <Select
              {...props}
              value={categoryId}
              onChange={(event) => setCategory(event.currentTarget.value)}
            >
              <option value="">{ar.common.choose}</option>
              {categories.data?.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={copy.searchItem}>
          {(props) => (
            <Input
              {...props}
              type="search"
              maxLength={200}
              disabled={!categoryId}
              value={search}
              onChange={(event) => setSearch(event.currentTarget.value)}
            />
          )}
        </Field>
      </div>
      {categoryId && q && (
        <LoadRecord query={results}>
          {({ items }) => {
            const available = items.filter(({ id }) => !chosen.has(id));
            return available.length ? (
              <ul className="grid max-h-52 gap-1 overflow-y-auto p-1">
                {available.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="flex min-h-target w-full items-center justify-between gap-2 rounded-control border border-seam bg-paper px-3 py-2 text-start hover:border-concrete"
                      onClick={() => {
                        onPick(item);
                        setSearch('');
                      }}
                    >
                      <bdi className="wrap-anywhere">{item.name}</bdi>
                      <bdi dir="ltr" className="text-small text-concrete">
                        {item.code}
                      </bdi>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-small text-concrete">{copy.noItems}</p>
            );
          }}
        </LoadRecord>
      )}
    </div>
  );
}

function Items({
  lines,
  error,
  onChange,
}: {
  lines: Line[];
  error?: string;
  onChange: (lines: Line[]) => void;
}) {
  const [picking, setPicking] = useState(false);
  const change = (id: number, values: Partial<Line>) =>
    onChange(
      lines.map((line) =>
        line.catalogItemId === id ? { ...line, ...values } : line,
      ),
    );
  return (
    <fieldset className="grid min-w-0 gap-3 rounded-panel border border-seam p-3">
      <legend className="px-1 text-small font-semibold">{copy.items}</legend>
      {lines.map((line) => (
        <div key={line.catalogItemId} className="grid gap-2">
          <div className="flex items-center justify-between gap-2">
            <bdi className="font-semibold wrap-anywhere">{line.name}</bdi>
            <Button
              iconOnly
              variant="ghost"
              aria-label={copy.removeItem(line.name)}
              onClick={() => onChange(lines.filter((other) => other !== line))}
            >
              <X size={18} aria-hidden="true" />
            </Button>
          </div>
          <div className="grid grid-cols-2 items-end gap-2">
            <Field label={copy.quantityOf(line.name, line.unitName)}>
              {(props) => (
                <NumberInput
                  {...props}
                  value={line.quantity}
                  onValueChange={(value) =>
                    change(line.catalogItemId, { quantity: value })
                  }
                />
              )}
            </Field>
            <Field label={copy.totalOf(line.name)}>
              {(props) => (
                <NumberInput
                  {...props}
                  value={line.lineTotal}
                  onValueChange={(value) =>
                    change(line.catalogItemId, { lineTotal: value })
                  }
                />
              )}
            </Field>
          </div>
        </div>
      ))}
      {error && (
        <p role="alert" className="text-small text-danger-fg">
          {error}
        </p>
      )}
      {picking ? (
        <ItemPicker
          chosen={new Set(lines.map(({ catalogItemId }) => catalogItemId))}
          onPick={(item) => {
            setPicking(false);
            onChange([
              ...lines,
              {
                catalogItemId: item.id,
                name: item.name,
                unitName: item.unit.name,
                quantity: '',
                lineTotal: '',
              },
            ]);
          }}
        />
      ) : (
        <Button
          variant="secondary"
          className="justify-self-start"
          onClick={() => setPicking(true)}
        >
          {copy.addItem}
        </Button>
      )}
    </fieldset>
  );
}

/** Records one cost: from the buyer's own عهدة, or by accounting from any treasury or عهدة. */
export function SiteCostDialog({
  scope,
  siteId: fixedSite,
  onClose,
}: {
  scope: CostScope;
  siteId?: number;
  onClose: () => void;
}) {
  const canBrowse = useCan('catalog.view');
  const options = useQuery({
    queryKey: [...costsKey, 'options', scope],
    queryFn: ({ signal }) => costsApi.options(scope, signal),
  });
  const today = cairoToday(new Date());
  const [site, setSite] = useState(fixedSite ? String(fixedSite) : '');
  const [type, setType] = useState(materials);
  const [description, setDescription] = useState('');
  const [spentOn, setSpentOn] = useState(today);
  const [typed, setAmount] = useState('');
  const [allLines, setLines] = useState<Line[]>([]);
  const [photos, setPhotos] = useState<File[]>([]);
  const [payerKind, setPayerKind] = useState<'treasury' | 'custody'>(
    'treasury',
  );
  const [treasuryId, setTreasury] = useState('');
  const [person, setPerson] = useState<Person>();
  // With a single site in scope there is nothing to choose.
  const only =
    options.data?.sites.length === 1 ? String(options.data.sites[0]!.id) : '';
  const siteId = site || only;
  const lines = type === materials ? allLines : [];
  const amount = lines.length
    ? sumAmounts(lines.filter(validTotal).map(({ lineTotal }) => lineTotal))
    : typed;

  async function save(input: object) {
    const cost = await costsApi.create(scope, input);
    let failed = false;
    for (const photo of photos.slice(0, siteCostImageLimit))
      await costsApi.addPhoto(scope, cost.id, photo).catch(() => {
        failed = true;
      });
    // The money has moved either way, so a lost photo must not look like a failed save.
    if (failed)
      toastError({ message: copy.photoFailed, fix: copy.photoFailedFix });
  }
  return (
    <CashDialog<object>
      title={scope === 'own' ? copy.record : copy.recordForSite}
      description={scope === 'own' ? copy.fromMine : copy.forSite}
      submitLabel={ar.common.save}
      messages={copy.invalid}
      parse={(requestKey) => {
        const input = {
          siteId: Number(siteId),
          typeId: type === materials ? null : Number(type),
          description,
          spentOn,
          amount,
          items: lines.map(({ catalogItemId, quantity, lineTotal }) => ({
            catalogItemId,
            quantity,
            lineTotal,
          })),
          requestKey,
        };
        return scope === 'own'
          ? createDirectPurchase.safeParse(input)
          : recordSiteCost.safeParse({
              ...input,
              payer: {
                kind: payerKind,
                id:
                  payerKind === 'treasury'
                    ? Number(treasuryId)
                    : (person?.id ?? 0),
              },
            });
      }}
      save={save}
      success={copy.saved}
      onClose={onClose}
    >
      {(errors) => (
        <LoadRecord query={options}>
          {({ sites, types }) => (
            <>
              {!fixedSite && sites.length !== 1 && (
                <Field
                  label={copy.site}
                  hint={sites.length ? undefined : copy.noSites}
                  error={errors.siteId}
                  required
                >
                  {(props) => (
                    <Select
                      {...props}
                      value={site}
                      onChange={(event) => setSite(event.currentTarget.value)}
                    >
                      <option value="">{ar.common.choose}</option>
                      {sites.map(({ id, name }) => (
                        <option key={id} value={id}>
                          {name}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
              )}
              <Field label={copy.type} required>
                {(props) => (
                  <Select
                    {...props}
                    value={type}
                    onChange={(event) => setType(event.currentTarget.value)}
                  >
                    <option value={materials}>{copy.materials}</option>
                    {types.map(({ id, name }) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <NoteField
                label={copy.description}
                hint={copy.descriptionHint}
                required
                error={errors.description}
                value={description}
                onChange={setDescription}
              />
              {type === materials && canBrowse && (
                <Items
                  lines={allLines}
                  error={errors.items}
                  onChange={setLines}
                />
              )}
              {lines.length ? (
                <p className="text-small">
                  <strong className="text-subtitle">
                    <Money value={amount} />
                  </strong>{' '}
                  <span className="text-concrete">{copy.amountFromItems}</span>
                </p>
              ) : (
                <AmountField
                  label={copy.amount}
                  error={errors.amount}
                  value={typed}
                  onChange={setAmount}
                />
              )}
              <Field label={copy.spentOn} error={errors.spentOn} required>
                {(props) => (
                  <Input
                    {...props}
                    type="date"
                    dir="ltr"
                    max={today}
                    value={spentOn}
                    onChange={(event) => setSpentOn(event.currentTarget.value)}
                  />
                )}
              </Field>
              {scope === 'site' && (
                <>
                  <SegmentedChoice
                    label={copy.payer}
                    value={payerKind}
                    onChange={(value) =>
                      setPayerKind(value as 'treasury' | 'custody')
                    }
                    options={[
                      { value: 'treasury', label: copy.payerKinds.treasury },
                      { value: 'custody', label: copy.payerKinds.custody },
                    ]}
                  />
                  {payerKind === 'treasury' ? (
                    <TreasuryField
                      label={copy.payerKinds.treasury}
                      error={treasuryId ? undefined : errors.payer}
                      value={treasuryId}
                      onChange={setTreasury}
                    />
                  ) : (
                    <PersonField
                      search={costsApi.people}
                      error={person ? undefined : errors.payer}
                      value={person}
                      onChange={setPerson}
                    />
                  )}
                </>
              )}
              <Field
                label={copy.photos}
                hint={
                  photos.length
                    ? copy.photosChosen(
                        formatNumber(
                          Math.min(photos.length, siteCostImageLimit),
                        ),
                      )
                    : copy.photosHint
                }
              >
                {(props) => (
                  <Input
                    {...props}
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={(event) =>
                      setPhotos([...(event.currentTarget.files ?? [])])
                    }
                  />
                )}
              </Field>
            </>
          )}
        </LoadRecord>
      )}
    </CashDialog>
  );
}
