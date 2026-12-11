import * as s from '@purchasing-plus/shared';
import { Router, type Request } from 'express';

import { endpoint } from '../access/endpoint.js';
import { listPeople } from '../cash/service.js';
import { prepareImage } from '../catalog-images/pipeline.js';

import * as service from './service.js';

const recordId = (req: Request) => s.pathId.parse(req.params.id);

export const directPurchases = Router();
directPurchases.get(
  '/',
  ...endpoint(['directPurchases.view'], (ctx) =>
    service.ownCosts(ctx, s.cashPage.parse(ctx.req.query)),
  ),
);
directPurchases.get(
  '/options',
  ...endpoint(['directPurchases.view'], async (ctx) => service.options(ctx)),
);
directPurchases.post(
  '/',
  ...endpoint(
    ['directPurchases.view'],
    (ctx) =>
      service.buyDirectly(ctx, s.createDirectPurchase.parse(ctx.req.body)),
    201,
  ),
);
directPurchases.post(
  '/:id/images',
  ...endpoint(
    ['directPurchases.view'],
    (ctx) =>
      service.addImage(ctx, recordId(ctx.req), ctx.req.res!.locals.image),
    201,
    undefined,
    prepareImage,
  ),
);

export const siteCosts = Router();
siteCosts.get(
  '/sites',
  ...endpoint(['siteCosts.view'], (ctx) =>
    service.listSites(ctx, s.siteCostSites.parse(ctx.req.query)),
  ),
);
siteCosts.get(
  '/sites/:id',
  ...endpoint(['siteCosts.view'], (ctx) =>
    service.siteSummary(
      ctx,
      recordId(ctx.req),
      s.siteCostPeriod.parse(ctx.req.query),
    ),
  ),
);
siteCosts.get(
  '/sites/:id/entries',
  ...endpoint(['siteCosts.view'], async (ctx) =>
    service.siteCosts(
      ctx,
      recordId(ctx.req),
      s.siteCostFilters.parse(ctx.req.query),
    ),
  ),
);
siteCosts.get(
  '/options',
  ...endpoint(['siteCosts.record'], async (ctx) => service.options(ctx)),
);
siteCosts.get(
  '/people',
  ...endpoint(['siteCosts.record'], async (ctx) =>
    listPeople(ctx, s.custodyFilters.parse(ctx.req.query)),
  ),
);
siteCosts.post(
  '/',
  ...endpoint(
    ['siteCosts.record'],
    (ctx) => service.recordCost(ctx, s.recordSiteCost.parse(ctx.req.body)),
    201,
  ),
);
siteCosts.post(
  '/:id/images',
  ...endpoint(
    ['siteCosts.record'],
    (ctx) =>
      service.addImage(ctx, recordId(ctx.req), ctx.req.res!.locals.image),
    201,
    undefined,
    prepareImage,
  ),
);

export const expenseTypes = Router();
expenseTypes.get(
  '/',
  ...endpoint(['expenseTypes.view'], ({ tx, req }) => {
    const { page, pageSize, active } = s.catalogListFilters.parse(req.query);
    return service.listTypes(tx, page, pageSize, active);
  }),
);
expenseTypes.post(
  '/',
  ...endpoint(
    ['expenseTypes.create'],
    (ctx) => service.addType(ctx, s.createExpenseType.parse(ctx.req.body).name),
    201,
  ),
);
expenseTypes.patch(
  '/:id',
  ...endpoint(['expenseTypes.edit'], (ctx) =>
    service.editType(
      ctx,
      recordId(ctx.req),
      s.editExpenseType.parse(ctx.req.body),
    ),
  ),
);
expenseTypes.post(
  '/:id/deactivate',
  ...endpoint(['expenseTypes.delete'], (ctx) => {
    s.emptyInput.parse(ctx.req.body ?? {});
    return service.editType(ctx, recordId(ctx.req), { isActive: false });
  }),
);
expenseTypes.delete(
  '/:id',
  ...endpoint(['expenseTypes.delete'], (ctx) => {
    s.emptyInput.parse(ctx.req.body ?? {});
    return service.removeType(ctx, recordId(ctx.req));
  }),
);
