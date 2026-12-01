import {
  createSupplier,
  dataWesternDigits,
  editSupplier as editSupplierSchema,
  normalizeEgyptianMobile,
} from '@purchasing-plus/shared';

import { AppError } from '../../middleware/errors.js';
import {
  addSupplier,
  editSupplier,
  validatePhone,
} from '../suppliers/service.js';

import * as repo from './repo.js';
import {
  activeCell,
  joinNames,
  matchName,
  namedRows,
  normalizedName,
  splitNames,
  type Definition,
} from './schemas.js';

export const suppliers: Definition = {
  mainColumn: 'name',
  errorColumns: {
    INVALID_CATEGORIES: 'categories',
    INVALID_EGYPTIAN_MOBILE: 'whatsappNumber',
    DUPLICATE_WHATSAPP_NUMBER: 'whatsappNumber',
  },
  example: {
    name: 'مورد الكهرباء',
    contactPerson: 'أحمد',
    whatsappNumber: '01012345678',
    categories: 'كهربا',
    active: activeCell(true),
  },
  exportRows: async ({ tx }) =>
    (await repo.suppliers(tx)).map((supplier) => ({
      name: supplier.name,
      contactPerson: supplier.contactPerson,
      whatsappNumber: supplier.whatsappNumber,
      categories: joinNames(
        supplier.categories.map(({ category }) => category.name),
        '،',
      ),
      active: activeCell(supplier.isActive),
      notes: supplier.notes,
    })),
  prepare: async (ctx) => {
    const match = await namedRows(repo.suppliers)(ctx.tx);
    const categories = (await repo.nodes(ctx.tx)).filter(
      ({ parentId }) => parentId === null,
    );
    const seenNames = new Map<string | number, number>();
    const seenPhones = new Map<string | number, number>();
    return async (row) => {
      const name = row.text('name');
      const whatsappNumber = dataWesternDigits(row.text('whatsappNumber'));
      const normalized = normalizeEgyptianMobile(whatsappNumber);
      const existing = row.check('name', () =>
        match(name, (candidate) => normalized.ok && candidate.whatsappNumber === normalized.digits),
      );
      if (name)
        row.claim(
          seenNames,
          existing?.id ?? normalizedName(name),
          'name',
        );
      const categoryIds = splitNames(row.text('categories'), '،').flatMap(
        (label) => {
          const match = row.check(
            'categories',
            () => matchName(categories, label, ({ name }) => name) ?? null,
          );
          if (match === null)
            row.issue(
              'categories',
              'الفئة مش موجودة.',
              'استخدم أسماء الفئات الرئيسية.',
            );
          return match ? [match.id] : [];
        },
      );
      const isActive = row.active();
      if (!normalized.ok || row.claim(seenPhones, normalized.digits, 'whatsappNumber')) {
        try {
          await validatePhone(ctx.tx, whatsappNumber, existing?.id);
        } catch (error) {
          if (!(error instanceof AppError)) throw error;
          row.serviceError(error, 'whatsappNumber');
        }
      }
      const input = row.parse(
        createSupplier,
        {
          name,
          whatsappNumber,
          notes: row.text('notes'),
          contactPerson: row.text('contactPerson'),
          categoryIds,
          isActive: isActive === false ? false : undefined,
        },
        { categoryIds: 'categories' },
      );
      if (!input) return;
      return {
        kind: existing ? 'update' : 'create',
        identity: [existing?.id, existing?.updatedAt, categoryIds],
        run: () =>
          existing
            ? editSupplier(
                ctx,
                existing.id,
                editSupplierSchema.parse({ ...input, isActive }),
                'data.import',
              )
            : addSupplier(ctx, input, 'data.import'),
      };
    };
  },
};
