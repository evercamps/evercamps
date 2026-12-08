import { update } from '@evershop/postgres-query-builder';
import type { NextFunction, Request, Response } from 'express';
import { pool, translate } from '../../core.js';
import { normaliseNationalNumber } from '../../lib/nationalNumber.js';
import { normaliseValidNationalNumber } from '../../services/nationalNumberField.js';
import { sealNationalNumber } from '../../lib/nationalNumberStore.js';

// POST /api/fiscal-data  (storefront, logged-in customer)
// Body: { nationalNumber?: string }: the customer's own (payer); empty clears
// it. The children's national numbers are their participant field (#226),
// saved with the other participant answers (core updateMyParticipantFields).

function fail(response: Response, status: number, message: string) {
  response.status(status);
  response.json({ error: { status, message } });
}

export default async (request: Request, response: Response, _next: NextFunction) => {
  try {
    const req = request as any;
    const customer = req.locals?.customer ?? req.getCurrentCustomer?.();
    if (!customer?.customer_id) {
      fail(response, 401, 'Please log in first');
      return;
    }
    const body = (request.body || {}) as { nationalNumber?: string | null };

    if (body.nationalNumber !== undefined) {
      let value: string | null = null;
      if (normaliseNationalNumber(body.nationalNumber) !== '') {
        try {
          value = sealNationalNumber(normaliseValidNationalNumber(body.nationalNumber, translate));
        } catch (e) {
          fail(response, 400, (e as Error).message);
          return;
        }
      }
      await update('customer')
        .given({ national_number: value })
        .where('customer_id', '=', customer.customer_id)
        .execute(pool);
    }

    response.status(200);
    response.json({ data: { success: true } });
  } catch (e) {
    fail(response, 500, e instanceof Error ? e.message : String(e));
  }
};
