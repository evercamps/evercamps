import { select } from '@evershop/postgres-query-builder';
import { buildUrl } from '../../../../../lib/router/buildUrl.js';
import { camelCase } from '../../../../../lib/util/camelCase.js';
import { getCartByUUID } from '../../../../../modules/checkout/services/getCartByUUID.js';
import { memberPricesEnabled } from '../../../../../modules/camp/services/memberPricesSetting.js';
import { getParticipantFieldDefinitions } from '../../../../../modules/camp/services/participantFields/fieldService.js';
import { decodeAnswers } from '../../../../../modules/camp/services/participantFields/storage.js';

// A registration's kept answers as the parent typed them (a field's decode,
// e.g. an encrypted national number), as the JSON string of the GraphQL type.
function answersJson(extraData, definitions) {
  if (!extraData) {
    return null;
  }
  let answers = extraData;
  if (typeof answers === 'string') {
    try {
      answers = JSON.parse(answers);
    } catch {
      return extraData;
    }
  }
  return answers && typeof answers === 'object' ? JSON.stringify(decodeAnswers(answers, definitions)) : null;
}

export default {
  Query: {
    cart: async (_, { id }, { cartId }) => {
      try {
        const cart = await getCartByUUID(id || cartId);
        return camelCase(cart.exportData());
      } catch (error) {
        return null;
      }
    }
  },
  Cart: {
    items: async (cart) => {
      const items = cart.items || [];
      return items.map((item) => ({
        ...camelCase(item),
        removeApi: buildUrl('removeCartItem', {
          item_id: item.uuid,
          cart_id: cart.uuid
        }),
        updateQtyApi: buildUrl('updateCartItemQty', {
          cart_id: cart.uuid,
          item_id: item.uuid
        })
      }));
    },
    shippingAddress: async ({ shippingAddressId }, _, { pool }) => {
      const address = await select()
        .from('cart_address')
        .where('cart_address_id', '=', shippingAddressId)
        .load(pool);
      return address ? camelCase(address) : null;
    },
    billingAddress: async ({ billingAddressId }, _, { pool }) => {
      const address = await select()
        .from('cart_address')
        .where('cart_address_id', '=', billingAddressId)
        .load(pool);
      return address ? camelCase(address) : null;
    },
    addItemApi: (cart) => buildUrl('addCartItem', { cart_id: cart.uuid }),
    addPaymentMethodApi: (cart) =>
      buildUrl('addCartPaymentMethod', { cart_id: cart.uuid }),
    addShippingMethodApi: (cart) =>
      buildUrl('addCartShippingMethod', { cart_id: cart.uuid }),
    addContactInfoApi: (cart) =>
      buildUrl('addCartContactInfo', { cart_id: cart.uuid }),
    addAddressApi: (cart) => buildUrl('addCartAddress', { cart_id: cart.uuid }),
    addNoteApi: (cart) => buildUrl('addShippingNote', { cart_id: cart.uuid })
  },
  CartItem: {
    variantTitle: async (cartItem, _, { pool }) => {
      if (!cartItem.productVariantId) {
        return null;
      }
      const variant = await select('title')
        .from('product_variant')
        .where('product_variant_id', '=', cartItem.productVariantId)
        .load(pool);
      return variant?.title ?? null;
    },
    hasMemberPrice: async (cartItem, _, { pool }) => {
      // Member prices switched off in Camp settings (#210): never ask
      if (!cartItem.productVariantId || !(await memberPricesEnabled())) {
        return false;
      }
      const variant = await select('member_price')
        .from('product_variant')
        .where('product_variant_id', '=', cartItem.productVariantId)
        .load(pool);
      return variant?.member_price !== null && variant?.member_price !== undefined;
    },
    registrations: async (cartItem, _, { pool }) => {
      const registrations = cartItem.registrations || [];
      const { uuid: cartUuid } = await select('uuid')
      .from('cart')
      .where('cart_id', '=', cartItem.cartId)
      .load(pool);
      const definitions = registrations.length > 0 ? await getParticipantFieldDefinitions() : [];
      return registrations.map((registration) => ({
        ...camelCase(registration),
        // extra_data is a JSON column (pg returns an object) and freshly added
        // participants carry an object too; the GraphQL type is a JSON string.
        extraData: answersJson(registration.extraData, definitions),
        editApi: buildUrl('updateCartItemRegistration', {
          cart_id: cartUuid,
          item_id: cartItem.uuid,
          registration_id: registration.cartItemRegistrationId
        }),
        removeApi: buildUrl('removeCartItemRegistration', {
          cart_id: cartUuid,
          item_id: cartItem.uuid,
          registration_id: registration.cartItemRegistrationId
        })
      }));
    },
    total: ({ lineTotalInclTax }) =>
      // This field is deprecated, use lineTotalInclTax instead
      lineTotalInclTax,
    subTotal: ({ lineTotal }) =>
      // This field is deprecated, use lineTotal instead
      lineTotal
  }
};
