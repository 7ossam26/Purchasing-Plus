import {
  dataColumnLabel,
  dataColumns,
  formatNumber,
  maxDataFileBytes,
  type DataDraftPreview,
  type DataEdit,
  type DataEntity,
  type DataPreview,
} from '@purchasing-plus/shared';
import { ar, dataUi as copy } from '@purchasing-plus/shared/i18n/ar';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Download, Upload } from 'lucide-react';
import { useId, useRef, useState } from 'react';

import { Button } from '../../components/ui/button.js';
import { useConfirm } from '../../components/ui/dialogs.js';
import { ApiError, saveDownload } from '../../lib/api/client.js';
import { dataApi } from '../../lib/api/data.js';

import { DataIssues, DataRepair } from './data-repair.js';

function TransferError({ error, retry }: { error: Error; retry?: () => void }) {
  return (
    <div
      role="alert"
      className="grid justify-items-start gap-2 text-small text-danger-fg"
    >
      <p>
        {error.message} {error instanceof ApiError && error.fix}
      </p>
      {retry && (
        <Button variant="secondary" onClick={retry}>
          {ar.common.retry}
        </Button>
      )}
    </div>
  );
}

function DownloadFile({
  entity,
  kind,
}: {
  entity: DataEntity;
  kind: 'template' | 'blankTemplate' | 'export';
}) {
  const filename =
    entity +
    (kind === 'template' ? '-template.xlsx'
      : kind === 'blankTemplate' ? '-blank-template.xlsx' : '.xlsx');
  const download = useMutation({
    mutationFn: () => kind === 'export' ? dataApi.export(entity) : dataApi.template(entity, kind === 'blankTemplate'),
    onSuccess: (file) => saveDownload(file, filename),
  });
  return (
    <div className="grid justify-items-start gap-2">
      <Button
        variant="secondary"
        loading={download.isPending}
        onClick={() => download.mutate()}
      >
        <Download size={20} strokeWidth={1.75} aria-hidden="true" />
        {copy[kind]}
      </Button>
      {download.error && <TransferError error={download.error} />}
    </div>
  );
}

function Counts({
  result,
  committed = false,
  total,
  invalid,
}: {
  result: DataPreview;
  committed?: boolean;
  total?: number;
  invalid?: number;
}) {
  const counts = [
    [copy.totalRows, total],
    [committed ? copy.added : copy.create, result.create],
    [committed ? copy.updated : copy.update, result.update],
    [copy.invalidRows, invalid],
  ] as const;
  return (
    <dl className="flex flex-wrap gap-x-6 gap-y-2 text-small">
      {counts.map(([label, count]) => count === undefined ? null : (
        <div className="flex items-baseline gap-2" key={label}>
          <dt>{label}</dt>
          <dd className="numeric font-bold">{formatNumber(count)}</dd>
        </div>
      ))}
    </dl>
  );
}

type UploadDraft = { file: File; edits: DataEdit[] };
type CommitDraft = UploadDraft & { previewToken: string };

function rejectedPreview(error: Error | null): DataDraftPreview | undefined {
  if (!(error instanceof ApiError) || error.code !== 'DATA_IMPORT_INVALID') return;
  const result = error.details as DataDraftPreview | undefined;
  if (Array.isArray(result?.errors) && Array.isArray(result.repairRows)) return result;
}

function ImportFile({ entity }: { entity: DataEntity }) {
  const input = useRef<HTMLInputElement>(null);
  const status = useId();
  const client = useQueryClient();
  const confirm = useConfirm();
  const [file, setFile] = useState<File>();
  const [edits, setEdits] = useState<DataEdit[]>([]);
  const [editor, setEditor] = useState<{ row: number; column: string }>();
  const [selectionError, setSelectionError] = useState<Error>();
  const [notice, setNotice] = useState('');
  const confirmingReplacement = useRef(false);
  const preview = useMutation({
    mutationFn: ({ file, edits }: UploadDraft) => dataApi.preview(entity, file, { edits }),
  });
  const commit = useMutation({
    mutationFn: ({ file, edits, previewToken }: CommitDraft) =>
      dataApi.commit(entity, file, { edits, previewToken }),
    onSuccess: () => {
      if (entity === 'sites') {
        void client.invalidateQueries({ queryKey: ['sites'] });
        void client.invalidateQueries({ queryKey: ['users'] });
      } else void client.invalidateQueries({ queryKey: ['master-data'] });
    },
    onError: (error, draft) => {
      if (!(error instanceof ApiError) || error.code !== 'DATA_IMPORT_STALE') return;
      setNotice(copy.reviewChanged);
      preview.mutate({ file: draft.file, edits: draft.edits });
    },
  });
  const uncertain =
    commit.error instanceof ApiError && (commit.error.status === 0 || commit.error.status >= 500);
  const rejected = rejectedPreview(commit.error);
  const result = rejected ?? preview.data;
  const rows = new Map(result?.repairRows.map((row) => [row.row, row]));
  const current = editor && rows.get(editor.row);
  const editedRows = new Set(edits.map(({ row }) => row));
  const dirty = !!result && preview.variables?.edits !== edits;
  const ready = !!result?.previewToken && !dirty && !preview.isPending &&
    !rejected && (!commit.error || commit.error instanceof ApiError && commit.error.code === 'DATA_IMPORT_STALE');
  const blocked = result?.errors.length ? copy.blocked : copy.emptyFile;
  const statusText = dirty ? copy.editsPending : uncertain ? copy.uncertainCommit
    : ready ? copy.ready : blocked;

  function runPreview(current: File, nextEdits: DataEdit[], clearNotice = true) {
    if (clearNotice) setNotice('');
    commit.reset();
    preview.mutate({ file: current, edits: nextEdits });
  }

  async function select(files: FileList) {
    if (!files.length || commit.isPending || uncertain || confirmingReplacement.current) return;
    const next = files[0]!;
    setSelectionError(undefined);
    const message = files.length > 1 || !/\.(xlsx|csv)$/i.test(next.name)
      ? copy.fileIssues.upload
      : next.size > maxDataFileBytes ? copy.fileIssues.tooLarge
        : next.size === 0 ? copy.fileIssues.empty : undefined;
    if (message) {
      setSelectionError(new Error(message));
      return;
    }
    if (edits.length && !commit.data) {
      confirmingReplacement.current = true;
      const replace = await confirm({
        title: copy.discardTitle,
        description: copy.discardEdits,
        confirmLabel: copy.replaceFile,
      });
      confirmingReplacement.current = false;
      if (!replace) return;
    }
    const nextEdits: DataEdit[] = [];
    setFile(next);
    setEdits(nextEdits);
    setEditor(undefined);
    runPreview(next, nextEdits);
  }

  function saveRow(nextEdits: DataEdit[]) {
    const combined = edits.filter(({ row }) => row !== editor?.row).concat(nextEdits);
    if (JSON.stringify(combined) !== JSON.stringify(edits)) setEdits(combined);
    setEditor(undefined);
  }

  function clearFile() {
    setFile(undefined);
    setEdits([]);
    setEditor(undefined);
    setSelectionError(undefined);
    setNotice('');
    preview.reset();
    commit.reset();
    input.current?.focus();
  }

  return (
    <>
      <div className="grid gap-2">
        <input
          ref={input}
          type="file"
          accept=".xlsx,.csv"
          hidden
          onChange={(event) => {
            if (event.currentTarget.files) void select(event.currentTarget.files);
            event.currentTarget.value = '';
          }}
        />
        <Button
          variant="secondary"
          className="min-h-24 flex-col border-dashed"
          disabled={commit.isPending || uncertain}
          onClick={() => input.current?.click()}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            void select(event.dataTransfer.files);
          }}
        >
          <Upload size={20} strokeWidth={1.75} aria-hidden="true" />
          {file ? copy.replaceFile : copy.selectFile}
        </Button>
        <p className="text-small text-concrete">{copy.limits}</p>
        {file && (
          <p className="break-all text-small font-semibold">
            <bdi>{file.name}</bdi>
          </p>
        )}
      </div>
      {selectionError && <TransferError error={selectionError} />}
      {notice && <p role="status" className="text-small text-concrete">{notice}</p>}
      {preview.isPending && <p role="status">{copy.checking}</p>}
      {preview.error && file && (
        <TransferError error={preview.error} retry={() => runPreview(file, edits, false)} />
      )}
      {commit.data ? (
        <div
          role="status"
          className="grid gap-2 rounded-control bg-ppr-wash p-3 text-ppr-deep"
        >
          <p className="font-semibold">{copy.success}</p>
          <Counts result={commit.data} committed />
          <div><Button variant="secondary" onClick={clearFile}>{copy.anotherFile}</Button></div>
        </div>
      ) : (
        result && (
          <section className="grid min-w-0 gap-2 border-t border-seam pt-4">
            <h3 className="text-section">{copy.preview}</h3>
            <Counts
              result={result}
              total={result.totalRows}
              invalid={new Set(result.errors.filter(({ row }) => row > 2).map(({ row }) => row)).size}
            />
            {!!result.errors.length && (
              <DataIssues errors={result.errors} rows={rows} edit={(row, column) => setEditor({ row, column })} />
            )}
            {!uncertain && !commit.isPending && [...editedRows]
              .filter((row) => rows.has(row))
              .map((row) => (
                <div key={row}>
                  <Button variant="secondary" onClick={() => setEditor({ row, column: dataColumns[entity][0]! })}>
                    {copy.editRow(formatNumber(row))}
                  </Button>
                </div>
              ))}
            {commit.error && !uncertain && !rejected && !notice && (
              <TransferError error={commit.error} />
            )}
            <p id={status} role="status" className="text-small text-concrete">
              {statusText}
            </p>
            <div
              className={
                'flex flex-wrap gap-2 bg-paper py-2' +
                (ready || dirty || uncertain ? ' sticky bottom-0 sm:static' : '')
              }
            >
              {file && !uncertain && (dirty || !!rejected || !!commit.error && !notice) && (
                <Button onClick={() => runPreview(file, edits)} loading={preview.isPending}>
                  {copy.checkAgain}
                </Button>
              )}
              <Button
                aria-describedby={status}
                loading={commit.isPending}
                disabled={uncertain ? !commit.variables : !ready}
                onClick={() => {
                  if (uncertain && commit.variables) commit.mutate(commit.variables);
                  else if (file && ready && result.previewToken)
                    commit.mutate({ file, edits, previewToken: result.previewToken });
                }}
              >
                {commit.isPending ? copy.pending : uncertain ? copy.verifyCommit : copy.import}
              </Button>
            </div>
          </section>
        )
      )}
      {current && editor && (
        <DataRepair
          entity={entity}
          original={current}
          errors={result?.errors.filter((issue) => issue.row === current.row && issue.editable) ?? []}
          focus={editor.column}
          edits={edits.filter(({ row }) => row === current.row)}
          save={saveRow}
          close={() => setEditor(undefined)}
        />
      )}
    </>
  );
}

export function DataTransfer({
  entity,
  canImport,
  canExport,
}: {
  entity: DataEntity;
  canImport: boolean;
  canExport: boolean;
}) {
  const keys = dataColumns[entity];
  const visibleKeys = entity === 'catalog-items' ? keys.slice(0, 6) : keys;
  return (
    <section className="grid min-w-0 gap-4 rounded-panel border border-seam bg-paper p-4 sm:p-6">
      <div className="grid gap-1">
        <h2 className="text-section">{copy.entities[entity]}</h2>
        <p className="text-small text-concrete">
          {visibleKeys.map(dataColumnLabel).join('، ')}
        </p>
        {entity === 'sites' && (
          <p className="text-small text-concrete">{copy.siteScope}</p>
        )}
        {canImport && entity === 'catalog-items' && (
          <p className="text-small text-concrete">{copy.itemHint}</p>
        )}
        {canImport && entity === 'catalog-tree' && (
          <p className="text-small text-concrete">{copy.treeHint}</p>
        )}
        {canImport && <p className="text-small text-concrete">{copy.blanksHint}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        {canImport && <DownloadFile entity={entity} kind="template" />}
        {canImport && <DownloadFile entity={entity} kind="blankTemplate" />}
        {canExport && <DownloadFile entity={entity} kind="export" />}
      </div>
      {canImport && <ImportFile entity={entity} />}
    </section>
  );
}
