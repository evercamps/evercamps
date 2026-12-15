import { select } from '@evershop/postgres-query-builder';
import { pool } from '../../../lib/postgres/connection.js';
import { getConfig } from '../../../lib/util/getConfig.js';
import type { CartContext, ItemContext } from '../../checkout/services/cart/fields/types.js';
import { toPrice } from '../../checkout/services/toPrice.js';

/** A coupon row as loaded from the `coupon` table. */
export type Coupon = Record<string, any>;

export type DiscountCalculator = (cart: CartContext, coupon: Coupon) => Promise<boolean | void>;

interface ProductFilter {
  key: string;
  operator: string;
  value: any;
}

// Coupons apply to what is left after the automatic discounts (ADR-0016):
// the line's price minus its `automatic_discount_amount`.
function automaticOf(item: ItemContext): number {
  return parseFloat(item.getData('automatic_discount_amount')) || 0;
}

function lineBase(item: ItemContext, priceIncludingTax: boolean): number {
  const lineTotal = priceIncludingTax ? item.getData('line_total_incl_tax') : item.getData('line_total');
  return Math.max(lineTotal - automaticOf(item), 0);
}

function unitBase(item: ItemContext, priceIncludingTax: boolean): number {
  const finalPrice = priceIncludingTax ? item.getData('final_price_incl_tax') : item.getData('final_price');
  return Math.max(finalPrice - automaticOf(item) / item.getData('qty'), 0);
}

function cartBase(cart: CartContext, priceIncludingTax: boolean): number {
  return cart.getItems().reduce((total, item) => total + lineBase(item, priceIncludingTax), 0);
}

const priceIncludingTaxSetting = (): boolean => Boolean(getConfig('pricing.tax.price_including_tax', false));

const precisionOf = (): number => parseInt(String(getConfig('pricing.precision', '2')), 10);

async function setDiscounts(items: ItemContext[], discounts: Record<string, number>) {
  await Promise.all(
    items.map(async (item) => {
      await item.setData('discount_amount', discounts[item.getId() as string] || 0);
    })
  );
}

/**
 * Spreads `cartDiscountAmount` over the lines in proportion to what is left
 * of each; the last line takes the rounding difference.
 */
function spread(items: ItemContext[], cartDiscountAmount: number, cartSubTotal: number, priceIncludingTax: boolean) {
  const precision = precisionOf();
  const precisionFix = 10 ** precision;
  let distributedAmount = 0;
  const discounts: Record<string, number> = {};
  items.forEach((item, index) => {
    let sharedDiscount: number;
    if (index === items.length - 1) {
      sharedDiscount = (cartDiscountAmount * precisionFix - distributedAmount * precisionFix) / precisionFix;
      // Fix for rounding error
      sharedDiscount = parseFloat(sharedDiscount.toFixed(precision));
    } else {
      sharedDiscount = toPrice((lineBase(item, priceIncludingTax) * cartDiscountAmount) / cartSubTotal) as number;
    }
    discounts[item.getId() as string] = sharedDiscount;
    distributedAmount += sharedDiscount;
  });
  return discounts;
}

const COMPARE: Record<string, (a: number, b: number) => boolean> = {
  '=': (a, b) => a === b,
  '!=': (a, b) => a !== b,
  '>': (a, b) => a > b,
  '>=': (a, b) => a >= b,
  '<': (a, b) => a < b,
  '<=': (a, b) => a <= b
};

const toIds = (value: unknown[]): number[] => value.map((id) => parseInt(String(id).trim(), 10));

/** Whether a line matches one target product filter of a coupon. */
function matchesFilter(
  item: ItemContext,
  filter: ProductFilter,
  collections: Array<{ product_id: number; collection_id: number }>
): boolean {
  const { key, operator, value } = filter;
  const inOperator = ['IN', 'NOT IN'].includes(operator) && Array.isArray(value);
  switch (key) {
    case 'attribute_group': {
      if (!inOperator) return false;
      const included = toIds(value).includes(item.getData('group_id'));
      return operator === 'IN' ? included : !included;
    }
    case 'category': {
      if (!inOperator) return false;
      const included = toIds(value).includes(item.getData('category_id'));
      return operator === 'IN' ? included : !included;
    }
    case 'collection': {
      if (!inOperator) return false;
      const ids = toIds(value);
      const included = collections.some(
        (collection) => ids.includes(collection.collection_id) && collection.product_id === item.getData('product_id')
      );
      return operator === 'IN' ? included : !included;
    }
    case 'price': {
      const compare = COMPARE[operator];
      const price = parseFloat(value);
      if (!compare || !price) return false;
      return compare(item.getData('final_price'), price);
    }
    case 'sku': {
      if (!inOperator) return false;
      const included = (value as string[]).map((v) => v.trim()).includes(item.getData('product_sku'));
      return operator === 'IN' ? included : !included;
    }
    default:
      return true;
  }
}

export function registerDefaultCalculators(): DiscountCalculator[] {
  return [
    async function percentageDiscountToEntireOrderCalculator(cart, coupon) {
      const priceIncludingTax = priceIncludingTaxSetting();
      if (coupon.discount_type !== 'percentage_discount_to_entire_order') {
        return false;
      }
      const discountPercent = parseInt(coupon.discount_amount, 10);
      if (discountPercent <= 0 || discountPercent > 100) {
        return false;
      }
      const cartSubTotal = cartBase(cart, priceIncludingTax);
      if (cartSubTotal <= 0) {
        return false;
      }
      const cartDiscountAmount = toPrice((discountPercent * cartSubTotal) / 100) as number;
      const items = cart.getItems();
      await setDiscounts(items, spread(items, cartDiscountAmount, cartSubTotal, priceIncludingTax));
      return true;
    },
    async function fixedDiscountToEntireOrderCalculator(cart, coupon) {
      const priceIncludingTax = priceIncludingTaxSetting();
      if (coupon.discount_type !== 'fixed_discount_to_entire_order') {
        return false;
      }
      let cartDiscountAmount = toPrice(parseFloat(coupon.discount_amount) || 0) as number;
      if (cartDiscountAmount < 0) {
        return false;
      }
      const cartSubTotal = cartBase(cart, priceIncludingTax);
      if (cartSubTotal <= 0) {
        return false;
      }
      cartDiscountAmount = Math.min(cartDiscountAmount, cartSubTotal);
      const items = cart.getItems();
      await setDiscounts(items, spread(items, cartDiscountAmount, cartSubTotal, priceIncludingTax));
      return true;
    },
    async function discountToSpecificProductsCalculator(cart, coupon) {
      const priceIncludingTax = priceIncludingTaxSetting();
      if (
        !['fixed_discount_to_specific_products', 'percentage_discount_to_specific_products'].includes(
          coupon.discount_type
        )
      ) {
        return false;
      }
      const targetConfig = coupon.target_products;
      const maxQty = parseInt(targetConfig.maxQty, 10) || 0;
      if (maxQty <= 0) {
        return false;
      }
      const targetProducts: ProductFilter[] = targetConfig.products || [];
      let discountAmount = toPrice(parseFloat(coupon.discount_amount) || 0) as number;
      const discounts: Record<string, number> = {};
      const items = cart.getItems();
      // Get collections of all products
      const collections = await select()
        .from('product_collection')
        .where(
          'product_id',
          'IN',
          items.map((item) => item.getData('product_id'))
        )
        .execute(pool);

      items.forEach((item) => {
        // The line must match every target product filter
        if (!targetProducts.every((filter) => matchesFilter(item, filter, collections))) {
          return;
        }
        const id = item.getId() as string;
        if (coupon.discount_type === 'fixed_discount_to_specific_products') {
          discountAmount = Math.min(discountAmount, unitBase(item, priceIncludingTax));
          discounts[id] = Math.min(item.getData('qty'), maxQty) * discountAmount;
        } else {
          const discountPercent = Math.min(discountAmount, 100);
          discounts[id] = toPrice(
            ((discountPercent * unitBase(item, priceIncludingTax)) / 100) * Math.min(item.getData('qty'), maxQty)
          ) as number;
        }
      });

      await setDiscounts(items, discounts);
      return true;
    },
    async function buyXGetYCalculator(cart, coupon) {
      const priceIncludingTax = priceIncludingTaxSetting();
      if (coupon.discount_type !== 'buy_x_get_y') {
        return true;
      }
      const configs: Array<Record<string, any>> = coupon.buyx_gety;
      const items = cart.getItems();
      const discounts: Record<string, number> = {};
      configs.forEach((row) => {
        const sku = row.sku ?? null;
        const buyQty = parseInt(row.buy_qty, 10) || null;
        const getQty = parseInt(row.get_qty, 10) || null;
        const maxY = row.max_y.trim() ? Math.max(parseInt(row.max_y, 10), 0) : 10000000;
        const discount = row.discount ? parseFloat(row.discount) || 0 : 100;
        if (!sku || !buyQty || !getQty || discount <= 0 || discount > 100) {
          return;
        }

        items.forEach((item) => {
          if (item.getData('product_sku') === sku.trim() && item.getData('qty') >= buyQty + getQty) {
            const discountPerUnit = toPrice((discount * unitBase(item, priceIncludingTax)) / 100) as number;
            const discountAbleUnits = Math.floor(item.getData('qty') / buyQty) * getQty;
            discounts[item.getId() as string] =
              discountAbleUnits < maxY
                ? (toPrice(discountAbleUnits * discountPerUnit) as number)
                : (toPrice(discountPerUnit * maxY) as number);
          }
        });
      });

      await setDiscounts(items, discounts);
    }
  ];
}
