process.env.ALLOW_CONFIG_MUTATIONS = 'true';
import config from 'config';
import { describe, expect, it, beforeEach, jest } from '@jest/globals';
import { products } from '../products.js';
import { coupons } from '../coupons.js';
import { addProcessor } from '../../../../lib/util/registry.js';

// Automatic discounts on a cart (ADR-0016): worked out before the coupon,
// each line's `discount_amount` is the total of both, and admin carts get
// none.

// Settings come from the database; member prices are off here.
jest.unstable_mockModule('../../../setting/services/setting.js', () => ({
  getSetting: async (_name: string, defaultValue: unknown) => defaultValue,
  refreshSetting: async () => {}
}));

await import('../basicSetup.js');
const { Cart } = await import('../../services/cart/Cart.js');

config.util.setModuleDefaults('pricing', { tax: { price_including_tax: false } });

const CAMP = 300;
const SHIRT = 301;
const PERIODE = 7;
(products as any[]).push(
  { product_id: CAMP, name: 'Surfkamp', sku: 'AD-CAMP', price: 180, status: true, tax_class: null, manage_registrations: true },
  { product_id: SHIRT, name: 'T-shirt', sku: 'AD-SHIRT', price: 20, status: true, tax_class: null, manage_registrations: false }
);
coupons.push({
  coupon_id: 99,
  uuid: 'ad-coupon',
  status: true,
  description: '10% off',
  discount_amount: 10,
  free_shipping: false,
  discount_type: 'percentage_discount_to_entire_order',
  coupon: 'AD10',
  used_time: 0,
  target_products: [],
  condition: { order_qty: '', order_total: '' },
  user_condition: { email: '', groups: [''], purchased: '' },
  buyx_gety: [],
  max_uses_time_per_coupon: null,
  max_uses_time_per_customer: null,
  start_date: null,
  end_date: null
} as any);

// Week 3 (variants 3001 €180, 3002 €150) and week 5 (3003 €150)
const variants = [
  { product_variant_id: 3001, product_id: CAMP, sku: 'AD-W3A', price: '180.0000', member_price: null, status: true, total_seats: 50 },
  { product_variant_id: 3002, product_id: CAMP, sku: 'AD-W3B', price: '150.0000', member_price: null, status: true, total_seats: 50 },
  { product_variant_id: 3003, product_id: CAMP, sku: 'AD-W5', price: '150.0000', member_price: null, status: true, total_seats: 50 },
  { product_variant_id: 3011, product_id: SHIRT, sku: 'AD-SHIRT', price: '20.0000', member_price: null, status: true, is_default: true, total_seats: 50 }
];
const periodOf: Record<number, number> = { 3001: 31, 3002: 31, 3003: 51 };

let rules: any[] = [];
addProcessor('cartItemVariantLoaderFunction', () => async (productId: number, variantId: number | null) =>
  variants.find((v) =>
    variantId ? v.product_variant_id === variantId : v.product_id === productId && v.is_default
  ) ?? null
);
addProcessor('automaticDiscountLoaderFunction', () => async () => rules);
addProcessor('variantAttributeOptionLoaderFunction', () => async (attributeIds: number[], variantIds: number[]) =>
  attributeIds.includes(PERIODE)
    ? variantIds.map((id) => ({ variant_id: id, attribute_id: PERIODE, option_id: periodOf[id] ?? null }))
    : []
);

const sibling = {
  uuid: 'sib',
  name: 'Broer/zus-korting',
  amount: 10,
  combines: true,
  conditions: [{ type: 'same_variant_attribute', attributeId: PERIODE }]
};

const register = (firstName: string, variantId: number) => ({
  first_name: firstName,
  last_name: 'Peeters',
  product_variant_id: variantId
});

beforeEach(() => {
  rules = [sibling];
});

describe('automatic discounts on a cart', () => {
  it('takes the amount off each extra participant in the same period', async () => {
    const cart = new Cart({ status: 1 });
    const lou = await cart.addItem(CAMP, 1, register('Lou', 3001));
    const mia = await cart.addItem(CAMP, 1, register('Mia', 3002));
    const noa = await cart.addItem(CAMP, 1, register('Noa', 3003));

    expect(lou.getData('automatic_discount_amount')).toBe(0);
    expect(mia.getData('automatic_discount_amount')).toBe(10);
    expect(mia.getData('discount_amount')).toBe(10);
    expect(mia.getData('line_total_with_discount')).toBe(140);
    expect(noa.getData('automatic_discount_amount')).toBe(0);
    expect(cart.getData('automatic_discount_amount')).toBe(10);
    expect(cart.getData('discount_amount')).toBe(10);
    expect(cart.getData('automatic_discounts')).toEqual([{ uuid: 'sib', name: 'Broer/zus-korting', amount: 10 }]);
    expect(cart.getData('grand_total')).toBe(470);
  });

  it('applies the coupon to what is left after the automatic discount', async () => {
    const cart = new Cart({ status: 1 });
    await cart.addItem(CAMP, 1, register('Lou', 3001));
    const mia = await cart.addItem(CAMP, 1, register('Mia', 3002));
    await cart.setData('coupon', 'AD10');

    // 10% of 180 + 140 = 32, on top of the automatic 10
    expect(cart.getData('automatic_discount_amount')).toBe(10);
    expect(cart.getData('discount_amount')).toBe(42);
    expect(mia.getData('automatic_discount_amount')).toBe(10);
    expect(cart.getData('grand_total')).toBe(288);
  });

  it('never gives an automatic discount to merchandise', async () => {
    rules = [{ ...sibling, uuid: 'all', conditions: [] }];
    const cart = new Cart({ status: 1 });
    const shirt = await cart.addItem(SHIRT, 1);
    const lou = await cart.addItem(CAMP, 1, register('Lou', 3001));
    expect(shirt.getData('automatic_discount_amount')).toBe(0);
    expect(lou.getData('automatic_discount_amount')).toBe(10);
  });

  it('drops the discount when the extra participant is removed', async () => {
    const cart = new Cart({ status: 1 });
    const lou = await cart.addItem(CAMP, 1, register('Lou', 3001));
    const mia = await cart.addItem(CAMP, 1, register('Mia', 3002));
    expect(cart.getData('discount_amount')).toBe(10);
    await cart.removeItem(mia.getId());
    expect(lou.getData('automatic_discount_amount')).toBe(0);
    expect(cart.getData('discount_amount')).toBe(0);
    expect(cart.getData('automatic_discounts')).toEqual([]);
  });

  it('gives an admin cart no automatic discount', async () => {
    const cart = new Cart({ status: 1, created_by_admin: true });
    await cart.addItem(CAMP, 1, register('Lou', 3001));
    const mia = await cart.addItem(CAMP, 1, register('Mia', 3002));
    expect(mia.getData('automatic_discount_amount')).toBe(0);
    expect(cart.getData('discount_amount')).toBe(0);
    expect(cart.getData('automatic_discounts')).toEqual([]);
  });
});
