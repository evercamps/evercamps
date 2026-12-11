import { translate } from '../../../../lib/locale/translate/translate.js';
import { error } from '../../../../lib/log/logger.js';
import {
  INTERNAL_SERVER_ERROR,
  INVALID_PAYLOAD,
  OK
} from '../../../../lib/util/httpStatus.js';
import { getCartByUUID } from '../../services/getCartByUUID.js';
import { saveCart } from '../../services/saveCart.js';
import { pool } from '../../../../lib/postgres/connection.js';
import { collectAnswers } from '../../../camp/services/participantFields/fieldService.js';
import { loadFieldTarget } from '../../../camp/services/participantFields/target.js';
import type { Request, Response, NextFunction } from 'express';

export default async (request: Request, response: Response, next: NextFunction) => {
  try {
    let { cart_id, item_id, registration_id } = request.params;

    cart_id = cart_id instanceof Array ? cart_id[0] : cart_id;
    item_id = item_id instanceof Array ? item_id[0] : item_id;
    const reg_id: number = registration_id instanceof Array ? Number(registration_id[0]) : Number(registration_id);

    const cart = await getCartByUUID(cart_id);
    if (!cart) {
      response.status(INVALID_PAYLOAD);
      response.json({
        error: {
          message: translate('Invalid cart'),
          status: INVALID_PAYLOAD
        }
      });
      return;
    }
    const { extraData: rawExtraData } = request.body;
    let { firstName, lastName } = request.body;
    // Same checks as when the participant was added (#225): the fields asked
    // for this item's variant, required answers, type and each field's own
    // validation. Keep the format we received (a JSON string or an object).
    const cartItem = cart.getItem(item_id);
    const target = await loadFieldTarget(pool, {
      productId: cartItem?.getData('product_id'),
      variantId: cartItem?.getData('product_variant_id')
    });
    // A hidden answer (the national number) left empty or sent back as shown
    // keeps what this registration had (#249).
    const registration = (cartItem?.getData('registrations') || []).find(
      (r: Record<string, any>) => Number(r.cartItemRegistrationId) === reg_id
    );
    const kept = registration?.extraData;
    // A registration for one of the customer's own participants keeps that
    // participant's name (#244): another name would be another participant.
    if (registration?.participantId) {
      firstName = registration.firstName;
      lastName = registration.lastName;
    }
    const answers = await collectAnswers(rawExtraData ?? {}, target, { kept });
    const validated = Object.keys(answers).length > 0 ? answers : null;
    const extraData =
      typeof rawExtraData === 'string' ? (validated ? JSON.stringify(validated) : null) : validated;
    const item = await cart.updateCartItemRegistration(item_id, reg_id, {
      firstName,
      lastName,
      extraData
    });
    await saveCart(cart);
    response.status(OK);
    (response as any).$body = {
      data: {
        item: item.export(),
        count: cart.getItems().length,
        cartId: cart.getData('uuid')
      }
    };
    next();
  } catch (err: any) {
    error(err);
    response.status(INTERNAL_SERVER_ERROR);
    response.json({
      error: {
        status: INTERNAL_SERVER_ERROR,
        message: err.message
      }
    });
  }
};
