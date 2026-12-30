import { INTERNAL_SERVER_ERROR, INVALID_PAYLOAD, OK } from '../../../../lib/util/httpStatus.js';
import type { EvercampsRequest } from '../../../../types/request.js';
import type { EvercampsResponse } from '../../../../types/response.js';
import { DisplayOrderError, saveDisplayOrder } from '../../services/product/displayOrder.js';

// The Display order page saves the storefront's products in their new order
// (ADR-0017): { products: [uuid, ...] }.
export default async function saveProductDisplayOrder(
  request: EvercampsRequest,
  response: EvercampsResponse
): Promise<void> {
  try {
    await saveDisplayOrder(request.body?.products);
    response.status(OK);
    response.json({ data: { success: true } });
  } catch (e) {
    const status = e instanceof DisplayOrderError ? INVALID_PAYLOAD : INTERNAL_SERVER_ERROR;
    response.status(status);
    response.json({
      error: {
        status,
        message: e instanceof Error ? e.message : String(e)
      }
    });
  }
}
