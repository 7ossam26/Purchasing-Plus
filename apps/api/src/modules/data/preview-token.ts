import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

import type { DataEntity } from '@purchasing-plus/shared';
import { dataUi } from '@purchasing-plus/shared/i18n/ar';
import { z } from 'zod';

import { AppError } from '../../middleware/errors.js';
import type { Context } from '../access/endpoint.js';

const confirmation = z.tuple([z.uuid(), z.string().length(64), z.number().int()]);
const lifetime = 30 * 60 * 1000;
export const planHash = (plan: unknown) =>
  createHash('sha256').update(JSON.stringify(plan)).digest('hex');

export const stalePreview = () =>
  new AppError(409, 'DATA_IMPORT_STALE', dataUi.stalePreview, dataUi.recheck);

export function previewTokens(ctx: Context, entity: DataEntity, fingerprint: string) {
  function sign(payload: string) {
    return createHmac('sha256', ctx.req.app.locals.env.SESSION_SECRET)
      .update(JSON.stringify(['data-import-v1', ctx.viewer.userId, entity, fingerprint, payload]))
      .digest('base64url');
  }
  return {
    issue(plan: string) {
      const payload = Buffer.from(JSON.stringify([randomUUID(), plan, ctx.now.getTime() + lifetime])).toString('base64url');
      return `${payload}.${sign(payload)}`;
    },
    read(token?: string) {
      if (!token) throw stalePreview();
      const [payload, signature, extra] = token.split('.');
      if (!payload || !signature || extra !== undefined) throw stalePreview();
      const sent = Buffer.from(signature);
      const expected = Buffer.from(sign(payload));
      if (sent.length !== expected.length || !timingSafeEqual(sent, expected))
        throw stalePreview();
      const [id, plan, expiry] = confirmation.parse(
        JSON.parse(Buffer.from(payload, 'base64url').toString()),
      );
      return { id, plan, expired: expiry <= ctx.now.getTime() };
    },
  };
}
