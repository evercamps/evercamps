import { OK } from '../../../../lib/util/httpStatus.js';
import type { EvercampsRequest } from '../../../../types/request.js';
import type { EvercampsResponse } from '../../../../types/response.js';
import { updateAutomaticDiscount } from '../../services/automaticDiscount/automaticDiscountService.js';
import { sendAutomaticDiscountError } from '../../services/automaticDiscount/sendAutomaticDiscountError.js';

export default async function saveAutomaticDiscount(
  request: EvercampsRequest,
  response: EvercampsResponse
): Promise<void> {
  try {
    const discount = await updateAutomaticDiscount(String(request.params.id), request.body, {
      routeId: 'updateAutomaticDiscount'
    });
    response.status(OK);
    response.json({ data: { ...discount } });
  } catch (e) {
    sendAutomaticDiscountError(response, e);
  }
}
