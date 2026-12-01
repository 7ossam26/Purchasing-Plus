import { z } from 'zod';

import { dataUi } from './i18n/ar.js';

export const dataEntity = z.enum([
  'units',
  'sites',
  'attributes',
  'catalog-tree',
  'catalog-items',
  'suppliers',
]);
export type DataEntity = z.infer<typeof dataEntity>;
export const maxDataFileBytes = 10 * 1024 * 1024;
export const attributePairNumbers = Array.from({ length: 15 }, (_, i) => i + 1);

export const dataColumns = {
  units: ['name', 'active'],
  sites: ['name', 'address', 'active'],
  attributes: ['name', 'type', 'unitLabel', 'options', 'active'],
  'catalog-tree': ['path', 'codePrefix', 'active'],
  'catalog-items': [
    'code',
    'name',
    'path',
    'unit',
    'description',
    'active',
    ...attributePairNumbers.flatMap((n) => [`attribute${n}`, `value${n}`]),
  ],
  suppliers: [
    'name',
    'contactPerson',
    'whatsappNumber',
    'categories',
    'active',
    'notes',
  ],
} satisfies Record<DataEntity, readonly string[]>;

export function dataColumnLabel(key: string): string {
  const pair = /^(attribute|value)(\d+)$/.exec(key);
  if (pair)
    return (
      (pair[1] === 'attribute' ? dataUi.attribute : dataUi.value) +
      ' ' +
      pair[2]
    );
  return (
    dataUi.columns[key as keyof typeof dataUi.columns] ??
    (/^[A-Z]{1,3}$/.test(key) ? key : dataUi.file)
  );
}

export interface DataIssue {
  row: number;
  column: string;
  message: string;
  fix: string;
}

export interface DataPreview {
  create: number;
  update: number;
  errors: DataIssue[];
}

export const dataDraftInput = z.strictObject({
  edits: z.array(
    z.strictObject({
      row: z.number().int().min(3).max(Number.MAX_SAFE_INTEGER),
      column: z.string().min(1).max(32),
      value: z.string().max(32767).refine((value) => !value.includes('\0')),
    }),
  ),
  previewToken: z.string().min(1).max(512).optional(),
});
export type DataDraft = z.infer<typeof dataDraftInput>;
export type DataEdit = DataDraft['edits'][number];

export interface DataRepairRow {
  row: number;
  cells: Record<string, string>;
  originalCells?: Record<string, string>;
}

export interface DataDraftPreview extends DataPreview {
  totalRows: number;
  errors: (DataIssue & { cell?: string; editable?: boolean })[];
  repairRows: DataRepairRow[];
  previewToken?: string;
}

export function dataWesternDigits(text: string) {
  return text
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x6f0))
    .replaceAll('٫', '.');
}

export function dataRequiredColumn(entity: DataEntity, key: string) {
  switch (entity) {
    case 'catalog-tree':
      return key === 'path';
    case 'catalog-items':
      return ['name', 'path', 'unit'].includes(key);
    case 'attributes':
      return key === 'name' || key === 'type';
    case 'suppliers':
      return ['name', 'whatsappNumber', 'categories'].includes(key);
    default:
      return key === 'name';
  }
}
