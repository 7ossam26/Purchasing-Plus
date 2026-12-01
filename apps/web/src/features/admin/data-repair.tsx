import {
  dataColumnLabel,
  dataColumns,
  dataRequiredColumn,
  formatNumber,
  type DataDraftPreview,
  type DataEdit,
  type DataEntity,
  type DataRepairRow,
} from '@purchasing-plus/shared';
import { ar, dataUi as copy } from '@purchasing-plus/shared/i18n/ar';
import { useId, useState } from 'react';

import { Button } from '../../components/ui/button.js';
import { Modal } from '../../components/ui/modal.js';

const pageSize = 25;
type Issue = DataDraftPreview['errors'][number];

export function DataIssues({
  errors,
  rows,
  edit,
}: {
  errors: Issue[];
  rows: Map<number, DataRepairRow>;
  edit: (row: number, column: string) => void;
}) {
  const [visible, setVisible] = useState(pageSize);
  return (
    <div role="region" aria-label={copy.errors} className="grid gap-2">
      <ul className="divide-y divide-seam rounded-control border border-seam text-small">
        {errors.slice(0, visible).map((issue, index) => {
          const row = rows.get(issue.row);
          const value = row?.cells[issue.column];
          return (
            <li key={index} className="flex flex-wrap items-start justify-between gap-2 p-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap gap-x-2 font-semibold">
                  <span>{copy.row} <bdi className="numeric">{formatNumber(issue.row)}</bdi></span>
                  <span>{dataColumnLabel(issue.column)}</span>
                  {issue.cell && <bdi className="text-concrete">{issue.cell}</bdi>}
                </div>
                <p className="text-danger-fg">{issue.message}</p>
                <p className="text-concrete">{issue.fix}</p>
                {issue.editable && row && (
                  <p className="break-words text-concrete">
                    {copy.currentValue} <bdi>{value || copy.blankValue}</bdi>
                  </p>
                )}
              </div>
              {issue.editable && row && (
                <Button variant="secondary" onClick={() => edit(issue.row, issue.column)}>
                  {copy.editCell}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {(errors.length > visible || visible > pageSize) && (
        <div className="flex flex-wrap gap-2">
          {errors.length > visible && (
            <Button variant="secondary" onClick={() => setVisible(visible + pageSize)}>
              {copy.moreErrors}
            </Button>
          )}
          {visible > pageSize && (
            <Button variant="secondary" onClick={() => setVisible(pageSize)}>
              {copy.firstErrors}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

const fieldClass = 'min-h-target w-full min-w-0 rounded-control border border-seam bg-paper px-3 py-2';

function RepairField({
  entity,
  column,
  value,
  issues,
  focused,
  change,
}: {
  entity: DataEntity;
  column: string;
  value: string;
  issues: Issue[];
  focused: boolean;
  change: (value: string) => void;
}) {
  const id = useId();
  const props = {
    id,
    value,
    className: fieldClass,
    'aria-invalid': !!issues.length,
    'aria-describedby': issues.length ? id + '-issues' : undefined,
    'data-initial-focus': focused ? '' : undefined,
  };
  const choices = column === 'active'
    ? [copy.yes, copy.no]
    : column === 'type' ? [copy.text, copy.number, copy.select] : undefined;
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="text-small font-semibold">
        {dataColumnLabel(column)}
        {dataRequiredColumn(entity, column) && <span className="ms-2 text-concrete">{copy.required}</span>}
      </label>
      {choices ? (
        <select {...props} onChange={(event) => change(event.currentTarget.value)}>
          <option value="">{copy.blankValue}</option>
          {value && !choices.includes(value) && <option value={value}>{value}</option>}
          {choices.map((choice) => <option key={choice}>{choice}</option>)}
        </select>
      ) : ['description', 'notes', 'address'].includes(column) ? (
        <textarea {...props} rows={2} maxLength={32767} onChange={(event) => change(event.currentTarget.value)} />
      ) : (
        <input
          {...props}
          type="text"
          maxLength={32767}
          inputMode={column === 'whatsappNumber' ? 'tel' : undefined}
          dir={['code', 'codePrefix', 'whatsappNumber'].includes(column) ? 'ltr' : undefined}
          onChange={(event) => change(event.currentTarget.value)}
        />
      )}
      {!!issues.length && (
        <ul id={id + '-issues'} className="text-small text-danger-fg">
          {issues.map((issue, index) => <li key={index}>{issue.message} {issue.fix}</li>)}
        </ul>
      )}
    </div>
  );
}

export function DataRepair({
  entity,
  original,
  errors,
  focus,
  edits,
  save,
  close,
}: {
  entity: DataEntity;
  original: DataRepairRow;
  errors: Issue[];
  focus: string;
  edits: DataEdit[];
  save: (edits: DataEdit[]) => void;
  close: () => void;
}) {
  const base = original.originalCells ?? original.cells;
  const [values, setValues] = useState(() => ({
    ...base,
    ...Object.fromEntries(edits.map(({ column, value }) => [column, value])),
  }));
  const main = [...new Set([focus, ...errors.map(({ column }) => column)])];
  const columns = dataColumns[entity];
  const render = (column: string) => (
    <RepairField
      key={column}
      entity={entity}
      column={column}
      value={values[column] ?? ''}
      issues={errors.filter((issue) => issue.column === column)}
      focused={focus === column}
      change={(value) => setValues({ ...values, [column]: value })}
    />
  );
  return (
    <Modal open title={copy.editRow(formatNumber(original.row))} onClose={close}>
      <form className="grid gap-4" onSubmit={(event) => {
        event.preventDefault();
        save(columns.flatMap((column) => {
          const value = (values[column] ?? '').trim();
          return value !== (base[column] ?? '')
            ? [{ row: original.row, column, value }]
            : [];
        }));
      }}>
        {main.map(render)}
        {main.length < columns.length && (
          <details>
            <summary className="min-h-target cursor-pointer py-2 font-semibold">{copy.otherFields}</summary>
            <div className="grid gap-3">{columns.filter((column) => !main.includes(column)).map(render)}</div>
          </details>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit">{copy.saveEdits}</Button>
          {!!edits.length && (
            <Button type="button" variant="secondary" onClick={() => save([])}>
              {copy.resetEdits}
            </Button>
          )}
          <Button type="button" variant="secondary" onClick={close}>{ar.common.cancel}</Button>
        </div>
      </form>
    </Modal>
  );
}
