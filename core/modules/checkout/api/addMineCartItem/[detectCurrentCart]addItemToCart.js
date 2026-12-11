import { select } from '@evershop/postgres-query-builder';
import { translate } from '../../../../lib/locale/translate/translate.js';
import { error } from '../../../../lib/log/logger.js';
import { pool } from '../../../../lib/postgres/connection.js';
import {
  INTERNAL_SERVER_ERROR,
  INVALID_PAYLOAD,
  OK
} from '../../../../lib/util/httpStatus.js';
import {
  getContextValue,
  setContextValue
} from '../../../graphql/services/contextHelper.js';
import { createNewCart } from '../../services/createNewCart.js';
import { getCartByUUID } from '../../services/getCartByUUID.js';
import { saveCart } from '../../services/saveCart.js';
import {
  collectAnswers,
  getParticipantFieldDefinitions
} from '../../../camp/services/participantFields/fieldService.js';
import { readStoredAnswers } from '../../../camp/services/participantFields/storage.js';
import { loadFieldTarget } from '../../../camp/services/participantFields/target.js';

export default async (request, response, next) => {
  try {
    let cartId = getContextValue(request, 'cartId');
    let cart;
    if (!cartId) {
      // Create a new cart
      const { sessionID, customer } = request.locals;
      cart = await createNewCart(sessionID, customer || {});
      cartId = cart.getData('uuid');
    } else {
      cart = await getCartByUUID(cartId); // Cart object
    }
    // product_variant_id is optional: without it the product's default variant is used.
    const { sku, qty, product_variant_id, participant_uuid } = request.body;
    let { first_name, last_name } = request.body;

    // A logged-in customer may pick one of their own participants (#244,
    // ADR-0014): the name comes from that participant, and its stored answer
    // of a hidden field (the national number) is kept when sent back as shown.
    let participant = null;
    if (participant_uuid) {
      const customerId = request.locals?.customer?.customer_id;
      if (customerId) {
        const { rows } = await pool.query(
          `SELECT * FROM participant WHERE uuid::text = $1 AND customer_id = $2`,
          [String(participant_uuid), customerId]
        );
        participant = rows[0] ?? null;
      }
      if (!participant) {
        response.status(INVALID_PAYLOAD);
        response.json({
          error: {
            status: INVALID_PAYLOAD,
            message: translate('Participant not found')
          }
        });
        return;
      }
      first_name = participant.first_name;
      last_name = participant.last_name;
    }

    // Load the product by sku
    const product = await select()
      .from('product')
      .where('sku', '=', sku)
      .and('status', '=', 1)
      .load(pool);

    if (!product) {
      response.status(INVALID_PAYLOAD);
      response.json({
        error: {
          status: INVALID_PAYLOAD,
          message: translate('Product not found')
        }
      });
      return;
    }

    if (product.manageRegistrations === 1) {
    if (!first_name || !last_name) {
      response.status(INVALID_PAYLOAD);
      response.json({
        error: {
          status: INVALID_PAYLOAD,
          message: translate('First name and last name are required')
        }
      });
      return;
    }
  }

    // Participant fields (#225): the fields asked for this variant, checked
    // for required answers, by type and by each field's own validation.
    const answers =
      first_name && last_name
        ? await collectAnswers(
            request.body,
            await loadFieldTarget(pool, { productId: product.product_id, variantId: product_variant_id }),
            participant
              ? { kept: readStoredAnswers(participant, await getParticipantFieldDefinitions()) }
              : {}
          )
        : {};
    const extraData = Object.keys(answers).length > 0 ? answers : undefined;

    // If everything is fine, add the product to the cart
    const item = await cart.addItem(product.product_id, parseInt(qty, 10), {
      request,
      first_name,
      last_name,
      extraData,
      product_variant_id,
      participantId: participant?.participant_id
    });
    await saveCart(cart);
    // Set the new cart id to the context, so next middleware can use it
    setContextValue(request, 'cartId', cart.getData('uuid'));
    response.status(OK);
    response.$body = {
      data: {
        item: item.export(),
        count: cart.getData('total_qty'),
        cartId: cart.getData('uuid')
      }
    };
    next();
  } catch (e) {
    error(e);
    response.status(INTERNAL_SERVER_ERROR);
    response.json({
      error: {
        status: INTERNAL_SERVER_ERROR,
        // (was `error.message` - the logger function - so the reason was lost)
        message: e.message
      }
    });
  }
};
