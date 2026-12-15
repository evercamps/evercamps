import { OK } from '../../../../lib/util/httpStatus.js';
import type { EvercampsRequest } from '../../../../types/request.js';
import type { EvercampsResponse } from '../../../../types/response.js';
import { deleteAutomaticDiscount as deleteDiscount } from '../../services/automaticDiscount/automaticDiscountService.js';
import { sendAutomaticDiscountError } from '../../services/automaticDiscount/sendAutomaticDiscountError.js';

export default async function deleteAutomaticDiscount(
  request: EvercampsRequest,
  response: EvercampsResponse
): Promise<void> {
  try {
    const discount = await deleteDiscount(String(request.params.id), { routeId: 'deleteAutomaticDiscount' });
    response.status(OK);
    response.json({ data: discount });
  } catch (e) {
    sendAutomaticDiscountError(response, e);
  }
}
