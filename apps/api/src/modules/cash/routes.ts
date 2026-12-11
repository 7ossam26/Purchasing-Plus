import * as s from '@purchasing-plus/shared';
import { Router, type Request } from 'express';

import { endpoint } from '../access/endpoint.js';

import * as service from './service.js';

const recordId = (req: Request) => s.pathId.parse(req.params.id);

export const treasuries = Router();
treasuries.get(
  '/',
  ...endpoint(['treasuries.view'], (ctx) => service.listTreasuries(ctx)),
);
treasuries.post(
  '/',
  ...endpoint(
    ['treasuries.manage'],
    (ctx) => service.addTreasury(ctx, s.createTreasury.parse(ctx.req.body)),
    201,
  ),
);
treasuries.post(
  '/movements',
  ...endpoint(
    ['treasuries.move'],
    (ctx) => service.moveCash(ctx, s.moveTreasuryCash.parse(ctx.req.body)),
    201,
  ),
);
treasuries.post(
  '/movements/:id/reverse',
  ...endpoint(
    ['treasuries.reverse'],
    (ctx) =>
      service.reverseMovement(
        ctx,
        recordId(ctx.req),
        s.reverseCashMovement.parse(ctx.req.body),
      ),
    201,
  ),
);
treasuries.get(
  '/:id',
  ...endpoint(['treasuries.view'], (ctx) =>
    service.getTreasury(ctx, recordId(ctx.req)),
  ),
);
treasuries.patch(
  '/:id',
  ...endpoint(['treasuries.manage'], (ctx) =>
    service.editTreasury(
      ctx,
      recordId(ctx.req),
      s.editTreasury.parse(ctx.req.body),
    ),
  ),
);
treasuries.get(
  '/:id/movements',
  ...endpoint(['treasuries.view'], (ctx) =>
    service.treasuryMovements(
      ctx,
      recordId(ctx.req),
      s.cashPage.parse(ctx.req.query),
    ),
  ),
);

export const custodies = Router();
custodies.get(
  '/',
  ...endpoint(['custodies.viewAll'], (ctx) =>
    service.listCustodies(ctx, s.custodyFilters.parse(ctx.req.query)),
  ),
);
custodies.get(
  '/people',
  ...endpoint(['custodies.handOver'], (ctx) =>
    service.listPeople(ctx, s.custodyFilters.parse(ctx.req.query)),
  ),
);
custodies.get(
  '/me',
  ...endpoint(['custodies.view'], (ctx) =>
    service.getCustody(ctx, ctx.viewer.userId),
  ),
);
custodies.get(
  '/me/movements',
  ...endpoint(['custodies.view'], (ctx) =>
    service.custodyMovements(
      ctx,
      ctx.viewer.userId,
      s.cashPage.parse(ctx.req.query),
    ),
  ),
);
custodies.get(
  '/:id',
  ...endpoint(['custodies.view'], (ctx) =>
    service.getCustody(ctx, recordId(ctx.req)),
  ),
);
custodies.get(
  '/:id/movements',
  ...endpoint(['custodies.view'], (ctx) =>
    service.custodyMovements(
      ctx,
      recordId(ctx.req),
      s.cashPage.parse(ctx.req.query),
    ),
  ),
);
custodies.post(
  '/:id/handovers',
  ...endpoint(
    ['custodies.handOver'],
    (ctx) =>
      service.handOver(
        ctx,
        recordId(ctx.req),
        s.handOverCustody.parse(ctx.req.body),
      ),
    201,
  ),
);
custodies.post(
  '/:id/settlements',
  ...endpoint(
    ['custodies.settle'],
    (ctx) =>
      service.settle(
        ctx,
        recordId(ctx.req),
        s.settleCustody.parse(ctx.req.body),
      ),
    201,
  ),
);
