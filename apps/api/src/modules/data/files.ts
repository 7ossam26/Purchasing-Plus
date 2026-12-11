import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';

import {
  dataColumnLabel,
  dataColumns,
  dataDraftInput,
  dataEntity,
  dataRequiredColumn,
  maxDataFileBytes,
  type DataDraft,
  type DataEntity,
  type DataIssue,
} from '@purchasing-plus/shared';
import { dataUi } from '@purchasing-plus/shared/i18n/ar';
import Busboy from 'busboy';
import ExcelJS from 'exceljs';
import type { Request, Response } from 'express';

import { AppError } from '../../middleware/errors.js';

export type Cells = Record<string, string | boolean>;
export type FileRow = {
  number: number;
  cells: Record<string, string>;
  originalCells?: Record<string, string>;
};
type FileIssue = DataIssue & { cell?: string; editable?: boolean };
export type DataFile = {
  rows: FileRow[];
  errors: FileIssue[];
  columns: Map<string, string>;
  draft?: DataDraft;
  fingerprint: string;
};
export const excelMime =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const badUpload = (
  message = dataUi.fileIssues.upload,
  fix = dataUi.fileIssues.useTemplate,
) =>
  new AppError(
    422,
    'INVALID_DATA_FILE',
    message,
    fix,
  );
const tooLarge = () =>
  new AppError(
    422,
    'DATA_FILE_TOO_LARGE',
    dataUi.fileIssues.tooLarge,
    dataUi.fileIssues.split,
  );

export async function uploadData(req: Request, entity: DataEntity) {
  const upload = await new Promise<{
    filename: string;
    bytes: Buffer;
    draft?: DataDraft;
  }>(
    (resolve, reject) => {
      let parser: ReturnType<typeof Busboy>;
      try {
        parser = Busboy({
          headers: req.headers,
          limits: {
            files: 1,
            fields: 1,
            parts: 3,
            fieldSize: maxDataFileBytes + 1,
            fileSize: maxDataFileBytes + 1,
          },
        });
      } catch {
        reject(badUpload());
        return;
      }
      const chunks: Buffer[] = [];
      let filename = '';
      let draft: DataDraft | undefined;
      let error: AppError | undefined;
      parser.on('file', (field, stream, info) => {
        if (field === 'file') filename = info.filename ?? '';
        stream.on('data', (chunk: Buffer) => {
          if (filename) chunks.push(chunk);
        });
        stream.on('limit', () => {
          error = tooLarge();
        });
        stream.on('error', () => reject(badUpload()));
      });
      parser.on('field', (field, value, info) => {
        if (field !== 'draft' || draft || info.valueTruncated || Buffer.byteLength(value) > maxDataFileBytes) {
          error ??= badUpload(dataUi.fileIssues.invalidDraft);
          return;
        }
        try {
          draft = dataDraftInput.parse(JSON.parse(value));
        } catch {
          error ??= badUpload(dataUi.fileIssues.invalidDraft);
        }
      });
      for (const event of ['filesLimit', 'fieldsLimit', 'partsLimit'] as const)
        parser.on(event, () => {
          error ??= badUpload();
        });
      const aborted = () => parser.destroy(badUpload());
      req.once('aborted', aborted);
      parser.on('error', () => reject(badUpload()));
      parser.on('close', () => {
        req.off('aborted', aborted);
        if (error || !filename) reject(error ?? badUpload());
        else resolve({ filename, bytes: Buffer.concat(chunks), draft });
      });
      req.pipe(parser);
    },
  );
  const { bytes, filename, draft } = upload;
  if (bytes.length > maxDataFileBytes) throw tooLarge();
  const format = /\.(xlsx|csv)$/i.exec(filename)?.[1]?.toLowerCase();
  if (format !== 'xlsx' && format !== 'csv') throw badUpload();
  const file = await readData(entity, format, bytes);
  if (draft) applyEdits(file, draft);
  const edits = [...(draft?.edits ?? [])].sort(
    (a, b) => a.row - b.row || a.column.localeCompare(b.column),
  );
  return {
    ...file,
    draft,
    fingerprint: createHash('sha256')
      .update(JSON.stringify([format, createHash('sha256').update(bytes).digest('hex'), edits]))
      .digest('hex'),
  };
}

function cellText(cell: ExcelJS.Cell): string | undefined {
  if (cell.isMerged) return undefined;
  const value = cell.value;
  if (value == null) return '';
  if (
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    typeof value === 'number'
  )
    return String(value).trim();
  if ('richText' in value)
    return value.richText
      .map(({ text }) => text)
      .join('')
      .trim();
  return undefined;
}

async function readData(
  entity: DataEntity,
  format: 'xlsx' | 'csv',
  bytes: Buffer,
): Promise<Pick<DataFile, 'rows' | 'errors' | 'columns'>> {
  const book = new ExcelJS.Workbook();
  let sheet: ExcelJS.Worksheet;
  if (!bytes.length) throw badUpload(dataUi.fileIssues.empty);
  if (format === 'xlsx') {
    try {
      await book.xlsx.load(new Uint8Array(bytes).buffer);
    } catch {
      throw badUpload(dataUi.fileIssues.workbook);
    }
    if (book.worksheets.length !== 1)
      throw badUpload(dataUi.fileIssues.worksheets, dataUi.fileIssues.oneSheet);
    sheet = book.worksheets[0]!;
  } else {
    let csv: string;
    try {
      csv = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      throw badUpload(dataUi.fileIssues.encoding, dataUi.fileIssues.utf8);
    }
    if (csv.includes('\0'))
      throw badUpload(dataUi.fileIssues.encoding, dataUi.fileIssues.utf8);
    const machineHeader = csv.split(/\r\n|\n|\r/, 2)[1] ?? '';
    const delimiter = machineHeader.includes(';') && !machineHeader.includes(',') ? ';' : ',';
    try {
      sheet = await book.csv.read(Readable.from([csv]), {
        map: (cell: string) => cell,
        parserOptions: { delimiter },
      });
    } catch {
      throw badUpload(dataUi.fileIssues.csv, dataUi.fileIssues.useTemplate);
    }
  }
  const keys = dataColumns[entity];
  const keysByIndex = new Map<number, string>();
  const columns = new Map<string, string>();
  const errors: FileIssue[] = [];
  const rows: FileRow[] = [];
  const header = (row: number, column: string, message: string, cell?: string) =>
    errors.push({ row, column, message, fix: dataUi.fileIssues.headingsFix, cell });
  const labelRow = sheet.getRow(1);
  const keyRow = sheet.getRow(2);
  const uploadedKeys: string[] = [];
  for (let col = 1; col <= Math.max(keyRow.cellCount, labelRow.cellCount); col++) {
    const keyCell = keyRow.getCell(col);
    const key = cellText(keyCell);
    const labelCell = labelRow.getCell(col);
    const label = cellText(labelCell);
    const letter = keyCell.address.replace(/\d+$/, '');
    if (key) uploadedKeys.push(key);
    if (key === '' && label === '') continue;
    if (!key || !keys.includes(key)) {
      header(2, letter, dataUi.fileIssues.unknownHeading, keyCell.address);
      continue;
    }
    if (columns.has(key)) {
      header(2, key, dataUi.fileIssues.duplicateHeading, keyCell.address);
      continue;
    }
    keysByIndex.set(col, key);
    columns.set(key, letter);
    if (label !== dataColumnLabel(key))
      header(1, key, dataUi.fileIssues.invalidHeading, labelCell.address);
  }
  const otherEntity = dataEntity.options.find((candidate) =>
    candidate !== entity &&
    dataColumns[candidate].length === uploadedKeys.length &&
    dataColumns[candidate].every((key) => uploadedKeys.includes(key)),
  );
  if (otherEntity)
    throw badUpload(
      dataUi.fileIssues.wrongEntity(dataUi.entities[otherEntity], dataUi.entities[entity]),
      dataUi.fileIssues.headingsFix,
    );
  for (const key of keys) {
    if (!columns.has(key)) header(2, key, dataUi.fileIssues.missingHeading);
  }
  if (errors.length) return { rows, errors, columns };
  sheet.eachRow((row, number) => {
    if (number <= 2) return;
    const cells: FileRow['cells'] = {};
    let hasData = false;
    row.eachCell((cell, col) => {
      const value = cellText(cell);
      if (value === '') return;
      hasData = true;
      const key = keysByIndex.get(col);
      if (key && value !== undefined && !value.includes('\0'))
        cells[key] = value;
      else
        errors.push({
          row: number,
          column: key ?? cell.address.replace(/\d+$/, ''),
          message: key
            ? dataUi.fileIssues.unsupportedCell
            : dataUi.fileIssues.extraCell,
          fix: key
            ? dataUi.fileIssues.plainValue
            : dataUi.fileIssues.moveValue,
          cell: cell.address,
          editable: !!key,
        });
    });
    if (hasData) rows.push({ number, cells });
  });
  return { rows, errors, columns };
}

function applyEdits(
  file: Pick<DataFile, 'rows' | 'errors' | 'columns'>,
  draft: DataDraft,
) {
  const rows = new Map(file.rows.map((row) => [row.number, row]));
  const edited = new Set<string>();
  for (const { row, column, value } of draft.edits) {
    const target = rows.get(row);
    const key = `${row}:${column}`;
    if (!target || !file.columns.has(column) || edited.has(key))
      throw badUpload(dataUi.fileIssues.invalidDraft, dataUi.recheck);
    edited.add(key);
    target.originalCells ??= { ...target.cells };
    target.cells[column] = value.trim();
  }
  file.errors = file.errors.filter(
    ({ row, column, editable }) => !editable || !edited.has(`${row}:${column}`),
  );
}

export async function makeWorkbook(
  entity: DataEntity,
  rows: Cells[],
  kind: 'export' | 'template-example' | 'template-blank' = 'export',
) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet(dataUi.entities[entity], {
    views: [{ rightToLeft: true, state: 'frozen', ySplit: 2 }],
  });
  const keys = dataColumns[entity];
  sheet.columns = keys.map((key) => ({
    width: Math.max(18, key.length + 4),
    style: { numFmt: '@' },
  }));
  sheet.addRow(keys.map(dataColumnLabel)).font = { bold: true };
  sheet.addRow([...keys]);
  for (const row of rows) sheet.addRow(keys.map((key) => row[key] ?? ''));
  if (kind !== 'export') {
    for (const [i, key] of keys.entries()) {
      const heading = sheet.getCell(1, i + 1);
      if (dataRequiredColumn(entity, key)) {
        heading.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE7F1EC' } };
        heading.note = dataUi.required;
      }
      const choices =
        key === 'active' ? [dataUi.yes, dataUi.no]
          : key === 'type' ? [dataUi.text, dataUi.number, dataUi.select]
            : undefined;
      if (choices) {
        const column = heading.address.replace(/\d+$/, '');
        sheet.dataValidations.add(`${column}3:${column}1000`, {
          type: 'list',
          allowBlank: true,
          formulae: [`"${choices.join(',')}"`],
        });
      }
    }
    if (kind === 'template-example') {
      sheet.getRow(3).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F2EE' } };
      sheet.getCell(3, 1).note = dataUi.templateExampleHint;
    }
  }
  return Buffer.from(await book.xlsx.writeBuffer());
}

export function sendWorkbook(res: Response, filename: string, file: Buffer) {
  res.type(excelMime).attachment(filename).send(file);
}
