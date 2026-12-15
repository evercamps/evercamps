import { getConfig } from '../../../lib/util/getConfig.js';
import type { ItemContext, ItemField } from '../../checkout/services/cart/fields/types.js';
import { toPrice } from '../../checkout/services/toPrice.js';

export function registerCartItemPromotionFields(fields: ItemField[]): ItemField[] {
  return fields.concat(
    /** Adding fields to the Cart Item object */
    [
      {
        // The part of `discount_amount` that comes from automatic discounts
        // (ADR-0016). Set by the cart (applyAutomaticDiscounts); it keeps its
        // value when the line rebuilds, because the cart works it out again
        // on every build.
        key: 'automatic_discount_amount',
        resolvers: [
          async function resolver(this: ItemContext, value?: unknown) {
            if (this.getTriggeredField() === 'automatic_discount_amount') {
              return toPrice(this.getRequestedValue());
            }
            return toPrice((value as string | number | undefined) ?? 0);
          }
        ]
      },
      {
        // The line's total discount: automatic discounts and the coupon.
        // Set by the cart; 0 until then.
        key: 'discount_amount',
        resolvers: [
          async function resolver(this: ItemContext) {
            if (this.getTriggeredField() === 'discount_amount') {
              return toPrice(this.getRequestedValue());
            }
            return 0;
          }
        ]
      },
      {
        key: 'line_total_with_discount',
        resolvers: [
          async function resolver(this: ItemContext) {
            const priceIncludingTax = getConfig('pricing.tax.price_including_tax', false);
            if (!priceIncludingTax) {
              return this.getData('line_total') - this.getData('discount_amount');
            }
            return (
              this.getData('line_total_incl_tax') -
              this.getData('discount_amount') -
              this.getData('tax_amount')
            );
          }
        ],
        dependencies: ['line_total', 'line_total_incl_tax', 'tax_amount']
      },
      {
        key: 'line_total_with_discount_incl_tax',
        resolvers: [
          async function resolver(this: ItemContext) {
            const priceIncludingTax = getConfig('pricing.tax.price_including_tax', false);
            if (!priceIncludingTax) {
              return toPrice(
                this.getData('line_total') - this.getData('discount_amount') + this.getData('tax_amount')
              );
            }
            return toPrice(this.getData('line_total_incl_tax') - this.getData('discount_amount'));
          }
        ],
        dependencies: ['line_total_incl_tax', 'line_total', 'qty', 'tax_amount', 'discount_amount']
      }
    ]
  );
}
