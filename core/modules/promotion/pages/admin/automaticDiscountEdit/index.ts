import { select } from '@evershop/postgres-query-builder';
import type { NextFunction } from 'express';
import { pool } from '../../../../../lib/postgres/connection.js';
import { EvercampsRequest } from '../../../../../types/request.js';
import { EvercampsResponse } from '../../../../../types/response.js';
import { setContextValue } from '../../../../graphql/services/contextHelper.js';

export default async (
  request: EvercampsRequest,
  response: EvercampsResponse,
  next: NextFunction
): Promise<void> => {
  try {
    const discount = await select()
      .from('automatic_discount')
      .where('uuid', '=', request.params.id)
      .load(pool);

    if (discount === null) {
      response.status(404);
      next();
      return;
    }

    setContextValue(request, 'automaticDiscountId', discount.automatic_discount_id);
    setContextValue(request, 'pageInfo', {
      title: discount.name,
      description: discount.name
    });

    next();
  } catch (e) {
    next(e);
  }
};
