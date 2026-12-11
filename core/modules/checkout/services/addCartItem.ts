import { hookable } from '../../../lib/util/hookable.js';
import { getValue } from '../../../lib/util/registry.js';
import { Cart, Item } from './cart/Cart.js';

// Registration extra data is kept as a JSON string in the cart (like after a
// reload from the JSON column), whatever shape the API passed in.
function toJsonString(value: unknown): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  return typeof value === 'string' ? value : JSON.stringify(value);
}

async function addCartItem(
  cart: Cart,
  productID: number,
  qty: number | string,
  context: Record<string, unknown> = {}
): Promise<Item> {
  if (typeof context !== 'object' || context === null) {
    throw new Error('Context must be an object');
  }
  // Optional explicit variant (e.g. a week of a camp); without it the item
  // resolves to the product's default variant.
  const variantId = context.product_variant_id
    ? parseInt(String(context.product_variant_id), 10)
    : null;
  const newItem = await cart.createItem(productID, parseInt(qty as string, 10), variantId);
  
  context.cartData = cart.export();
  context.itemData = newItem.export();
  const item = await getValue('cartItemBeforeAdd', newItem, context);

  if (item.hasError()) {
    // Get the first error from the item.getErrors() object
    throw new Error(Object.values(item.getErrors())[0] as string);
  } else {
    let items = cart.getItems();
    let duplicateItem;
    // A registration is always its own line (ADR-0006), so each participant
    // pays their own price (e.g. a member price). Only items without
    // registrations (e.g. merchandise) merge into an existing line.
    const addsRegistration = Boolean(context.first_name && context.last_name);
    for (let i = 0; i < items.length && !addsRegistration; i += 1) {
      if (items[i].getData('product_sku') === item.getData('product_sku')) {
        await items[i].setData(
          'qty',
          item.getData('qty') + items[i].getData('qty')
        );

        if (items[i].hasError()) {
          throw new Error(Object.values(items[i].getErrors())[0] as string);
        }

        duplicateItem = items[i];
      }
    }

    if (!duplicateItem) {
      if (context.first_name && context.last_name) {
        await item.setData('registrations', [
          {
            firstName: context.first_name,
            lastName: context.last_name,
            // One of the logged-in customer's own participants (#244)
            ...(context.participantId ? { participantId: context.participantId } : {}),
            ...(context.extraData !== undefined && { extraData: toJsonString(context.extraData) })
          }
        ]);
      }
      items = items.concat(item);
    }
    await cart.setData('items', items, true);
    return duplicateItem || item;
  }
}

/**
 * Add item to cart service. This service will add an item to the cart.
 * @param {Cart} cart - The cart object to which the item will be added
 * @param {number} productID - The SKU of the product to be added
 * @param {number|string} qty - The quantity of the product to be added
 * @param {Record<string, unknown>} context - The context object containing additional data
 * @returns {Promise<Item>} The item that was added to the cart
 * @throws {Error} If the context is not an object or if there is an error
 */
export default async (
  cart: Cart,
  productID: number,
  qty: number | string,
  context: Record<string, unknown>
): Promise<Item> => {
  const item = await hookable(addCartItem, context)(
    cart,
    productID,
    qty,
    context
  );
  return item;
};
