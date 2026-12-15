import { buildUrl } from '../../../../lib/router/buildUrl.js';
import { OK } from '../../../../lib/util/httpStatus.js';
import type { EvercampsRequest } from '../../../../types/request.js';
import type { EvercampsResponse } from '../../../../types/response.js';
import { createAutomaticDiscount } from '../../services/automaticDiscount/automaticDiscountService.js';
import { sendAutomaticDiscountError } from '../../services/automaticDiscount/sendAutomaticDiscountError.js';

export default async function saveAutomaticDiscount(
  request: EvercampsRequest,
  response: EvercampsResponse
): Promise<void> {
  try {
    const discount = await createAutomaticDiscount(request.body, { routeId: 'createAutomaticDiscount' });
    response.status(OK);
    response.json({
      data: {
        ...discount,
        editUrl: buildUrl('automaticDiscountEdit', { id: discount.uuid })
      }
    });
  } catch (e) {
    sendAutomaticDiscountError(response, e);
  }
}
