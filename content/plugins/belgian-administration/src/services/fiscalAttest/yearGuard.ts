import { pool } from '../../core.js';
import { HttpError } from '../../lib/apiHandler.js';
import { isYearLocked, lockedYearMessage } from '../../lib/yearLock.js';
import { registrationYears } from './campYears.js';

// Refuses changes to a closed income year (#251): from 1 January of Y+2 its
// attests can't be generated, corrected, exported, discarded or edited.

export function assertYearOpen(year: number, now: Date = new Date()): void {
  if (isYearLocked(year, now)) {
    throw new HttpError(409, lockedYearMessage(year));
  }
}

/** Refuses when one of these registrations belongs to a closed year. */
export async function assertRegistrationsOpen(registrationIds: number[], now: Date = new Date()): Promise<void> {
  if (registrationIds.length === 0) {
    return;
  }
  for (const r of await registrationYears(pool as any, registrationIds)) {
    assertYearOpen(r.year, now);
  }
}

/** Refuses when a registration of this order belongs to a closed year. */
export async function assertOrderOpen(orderId: number, now: Date = new Date()): Promise<void> {
  const { rows } = await (pool as any).query(
    `SELECT oir.registration_id
     FROM order_item_registration oir
     JOIN order_item oi ON oi.order_item_id = oir.order_item_id
     WHERE oi.order_item_order_id = $1`,
    [orderId]
  );
  await assertRegistrationsOpen(
    rows.map((r: any) => r.registration_id),
    now
  );
}
