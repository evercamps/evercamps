import type { ItemContext, ItemField } from '../types.js';

// product_variant_id of a cart item: the explicitly chosen variant (validated
// against the product), otherwise the product's default variant. A product with
// only real variants needs one chosen: without it the order would hold no seat.
export const variantFields: ItemField[] = [
  {
    key: 'product_variant_id',
    resolvers: [
      async function(this: ItemContext, value?: number | string | null) {
        const requested =
          value === undefined || value === null || value === ''
            ? null
            : parseInt(String(value), 10);

        const variant = await this.getVariant(requested);
        if (requested !== null) {
          if (!variant || variant.product_id !== this.getData('product_id')) {
            this.setError('product_variant_id', 'This variant is not available for this product');
            return requested;
          }
        }
        if (!variant) {
          this.setError('product_variant_id', 'Please choose a week');
          return null;
        }
        // A disabled variant (e.g. a cancelled week) can't be booked; an item
        // already in the cart gets an error so checkout is blocked.
        if (variant.status === false) {
          this.setError('product_variant_id', 'This variant is no longer available');
          return variant.product_variant_id;
        }
        this.setError('product_variant_id', undefined);
        return variant.product_variant_id;
      }
    ],
    dependencies: ['product_id']
  }
];
