import { getConfig } from '../../../lib/util/getConfig.js';
import type { CartContext, CartField, ItemContext } from '../../checkout/services/cart/fields/types.js';
import { toPrice } from '../../checkout/services/toPrice.js';
import { applyAutomaticDiscounts } from './automaticDiscount/applyAutomaticDiscounts.js';
import { validateCoupon } from './couponValidator.js';
import { calculateDiscount } from './discountCalculator.js';

/** A price as a rounded number (toPrice can also return display text). */
const money = (value: unknown): number => Number(toPrice(Number(value) || 0));

const automaticOf = (item: ItemContext): number => money(item.getData('automatic_discount_amount'));

export function registerCartPromotionFields(fields: CartField[]): CartField[] {
  return fields.concat(
    /** Adding fields to the Cart object */
    [
      {
        key: 'coupon',
        resolvers: [
          async function resolver(this: CartContext, coupon?: string | null) {
            // Admin orders never apply coupons: the price the organiser
            // types is the price charged (ADR-0010).
            if (this.getData('created_by_admin') === true) {
              return null;
            }
            if (!coupon) {
              return null;
            }
            const check = await validateCoupon(this, coupon);
            return check === true ? coupon : null;
          }
        ],
        dependencies: ['items', 'created_by_admin'] // TODO: Add customer id and customer group id as a dependency
      },
      {
        // The automatic discounts that apply (ADR-0016), each with what it
        // takes off in total: [{ uuid, name, amount }]. Also puts each line's
        // share in its `automatic_discount_amount`. Stored on the cart and,
        // as a copy, on the order.
        key: 'automatic_discounts',
        resolvers: [
          async function resolver(this: CartContext) {
            return applyAutomaticDiscounts(this);
          }
        ],
        dependencies: ['items', 'created_by_admin', 'sub_total', 'sub_total_incl_tax']
      },
      {
        key: 'automatic_discount_amount',
        resolvers: [
          async function resolver(this: CartContext) {
            let total = 0;
            this.getItems().forEach((item) => {
              total += automaticOf(item);
            });
            return toPrice(total);
          }
        ],
        dependencies: ['automatic_discounts']
      },
      {
        // The total discount: automatic discounts first, then the coupon on
        // what is left (ADR-0016). Each line's `discount_amount` is the sum
        // of both, so tax and line totals take both into account.
        key: 'discount_amount',
        resolvers: [
          async function resolver(this: CartContext) {
            const coupon = this.getData('coupon');
            const items = this.getItems();
            // Calculators only set the lines they discount
            for (const item of items) {
              if (item.getData('discount_amount') !== 0) {
                await item.setData('discount_amount', 0);
              }
            }
            if (coupon) {
              await calculateDiscount(this, coupon);
            }
            const priceIncludingTax = getConfig('pricing.tax.price_including_tax', false);
            let discountAmount = 0;
            for (const item of items) {
              const automatic = automaticOf(item);
              const lineTotal = priceIncludingTax
                ? item.getData('line_total_incl_tax')
                : item.getData('line_total');
              const couponPart = Math.min(
                money(item.getData('discount_amount')),
                Math.max(lineTotal - automatic, 0)
              );
              const total = money(couponPart + automatic);
              if (item.getData('discount_amount') !== total) {
                await item.setData('discount_amount', total);
              }
              discountAmount += total;
            }
            return toPrice(discountAmount);
          }
        ],
        dependencies: ['coupon', 'automatic_discounts', 'sub_total', 'sub_total_incl_tax']
      },
      {
        key: 'tax_amount',
        resolvers: [
          async function resolver(this: CartContext, previousValue?: number) {
            return previousValue;
          }
        ],
        dependencies: ['discount_amount']
      },
      {
        key: 'sub_total_with_discount',
        resolvers: [
          async function resolver(this: CartContext) {
            const priceIncludingTax = getConfig('pricing.tax.price_including_tax', false);
            if (!priceIncludingTax) {
              return toPrice(this.getData('sub_total') - this.getData('discount_amount'));
            }
            return toPrice(
              this.getData('sub_total_incl_tax') - this.getData('discount_amount') - this.getData('tax_amount')
            );
          }
        ],
        dependencies: ['sub_total', 'sub_total_incl_tax', 'discount_amount', 'tax_amount']
      },
      {
        key: 'sub_total_with_discount_incl_tax',
        resolvers: [
          async function resolver(this: CartContext) {
            return toPrice(this.getData('sub_total_with_discount') + this.getData('tax_amount'));
          }
        ],
        dependencies: ['sub_total_with_discount', 'tax_amount']
      },
      {
        key: 'shipping_fee_excl_tax', // This is to make sure the shipping fee is calculated after the coupon validation
        resolvers: [],
        dependencies: ['coupon']
      },
      {
        key: 'grand_total',
        resolvers: [
          async function resolver(this: CartContext) {
            return toPrice(this.getData('sub_total_with_discount_incl_tax') + this.getData('shipping_fee_incl_tax'));
          }
        ],
        dependencies: ['sub_total_with_discount_incl_tax', 'shipping_fee_incl_tax']
      }
    ]
  );
}
