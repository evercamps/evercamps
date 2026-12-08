import type { NextFunction, Request, Response } from 'express';
import { pool } from '../../core.js';
import { isValidNationalNumber, normaliseNationalNumber } from '../../lib/nationalNumber.js';
import { sealNationalNumber } from '../../lib/nationalNumberStore.js';

// Extra middleware on core checkout route addCartAddress (POST
// /api/carts/:cart_id/addresses), before core's saveAddress. The payment step
// form posts the payer's national number (PayerNationalNumber.tsx) along with
// the billing address; it is validated and saved on the cart and, for a
// logged-in customer, on the customer. It is optional (#247): empty clears
// the cart's number and leaves the customer's alone. Requests without the
// field (e.g. the shipping address) pass through untouched.
export default async (request: Request, response: Response, next: NextFunction) => {
  const body = (request.body || {}) as Record<string, unknown>;
  if (body.payer_national_number === undefined) {
    next();
    return;
  }
  try {
    const digits = normaliseNationalNumber(body.payer_national_number);
    if (digits && !isValidNationalNumber(digits)) {
      response.status(400);
      response.json({
        error: { status: 400, message: 'Your national number is not a valid Belgian national number' }
      });
      return;
    }

    const cartUuid = String(request.params.cart_id ?? '');
    const cartResult = await (pool as any).query(
      `UPDATE cart SET payer_national_number = $1 WHERE uuid::text = $2 RETURNING customer_id`,
      [sealNationalNumber(digits), cartUuid]
    );

    const req = request as any;
    const customerId = req.locals?.customer?.customer_id ?? cartResult.rows[0]?.customer_id ?? null;
    if (customerId && digits) {
      await (pool as any).query(`UPDATE customer SET national_number = $1 WHERE customer_id = $2`, [
        sealNationalNumber(digits),
        customerId
      ]);
    }
    next();
  } catch (e) {
    response.status(500);
    response.json({ error: { status: 500, message: e instanceof Error ? e.message : String(e) } });
  }
};
