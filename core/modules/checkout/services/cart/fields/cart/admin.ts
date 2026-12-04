import type { CartContext, CartField } from '../types.js';

// A cart the admin builds on the server for an organiser's order (ADR-0010).
// It runs through the same fields and the same order creation as a parent's
// cart; the few admin exceptions (payment method `manual`, a price the
// organiser may overwrite, no stock block, no coupon) look at this flag.
// Only set from server code, never from a storefront request.
export const adminFields: CartField[] = [
  {
    key: 'created_by_admin',
    resolvers: [
      async function(this: CartContext, value?: any) {
        return value === true;
      }
    ]
  }
];
