import type { ItemContext, ItemField } from '../types.js';

/** Whether the item belongs to a cart the admin built for an organiser (ADR-0010) */
export function isAdminItem(item: ItemContext): boolean {
  const cart = item.getCart();
  try {
    return cart?.getData('created_by_admin') === true;
  } catch {
    // Field not registered (e.g. unit tests with a partial field list)
    return false;
  }
}

/**
 * The organiser's unit price for a line of an admin cart, in the same
 * convention as the catalog price (incl. tax when catalog prices include
 * tax). Null = the catalog price (variant price or member price). 0 is a free
 * place. Ignored on a storefront cart.
 */
export function priceOverrideOf(item: ItemContext): number | null {
  if (!isAdminItem(item)) {
    return null;
  }
  const value = item.getData('price_override');
  if (value === undefined || value === null || value === '') {
    return null;
  }
  const amount = typeof value === 'number' ? value : parseFloat(String(value));
  return Number.isNaN(amount) || amount < 0 ? null : amount;
}

export const adminItemFields: ItemField[] = [
  {
    key: 'price_override',
    resolvers: [
      // `value` is the requested value when price_override is being set,
      // otherwise the current one.
      async function(this: ItemContext, value?: any) {
        return value === undefined || value === '' ? null : value;
      }
    ]
  }
];
