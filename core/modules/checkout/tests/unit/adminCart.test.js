process.env.ALLOW_CONFIG_MUTATIONS = 'true';
import config from 'config';
import { products } from '../products.js';
import { addProcessor } from '../../../../lib/util/registry.js';
import { beforeEach, describe, it, expect, jest } from '@jest/globals';

// A cart the admin builds for an organiser's order (ADR-0010) is priced by
// the same rules as checkout, with the admin-only exceptions: the organiser
// may overwrite the line price (0 included), the payment method is `manual`,
// a full variant isn't blocked, and coupons never apply.

const settings = {};
jest.unstable_mockModule('../../../setting/services/setting.js', () => ({
  getSetting: async (name, defaultValue) => (name in settings ? settings[name] : defaultValue),
  refreshSetting: async () => {}
}));
await import('../basicSetup.js');
const { Cart, createNewCart } = await import('../../services/cart/Cart.js');

beforeEach(() => {
  settings.memberPricesEnabled = '1';
});

config.util.setModuleDefaults('pricing', {
  tax: {
    price_including_tax: false
  }
});

const CAMP = 200;
products.push({
  product_id: CAMP,
  name: 'Surfkamp',
  sku: 'ADMIN-CAMP',
  price: 230,
  status: true,
  qty: 100,
  manage_stock: true,
  // taxRates[1] = 10%
  tax_class: 1
});

const variants = [
  // Member price, and full: every seat is reserved
  { product_variant_id: 2001, product_id: CAMP, sku: 'ADMIN-CAMP-W1', price: '230.0000', member_price: '210.0000', status: true, total_seats: 2, reserved_seats: 2 },
  { product_variant_id: 2002, product_id: CAMP, sku: 'ADMIN-CAMP-W2', price: '230.0000', member_price: null, status: true, total_seats: 10, reserved_seats: 0 }
];

// Switched off by the organiser ("Stock availability: No"); stock not managed
const SWITCHED_OFF = 201;
products.push({
  product_id: SWITCHED_OFF,
  name: 'Zeilkamp',
  sku: 'ADMIN-OFF',
  price: 100,
  status: true,
  manage_stock: false,
  stock_availability: false,
  tax_class: 1
});
variants.push({ product_variant_id: 2011, product_id: SWITCHED_OFF, sku: 'ADMIN-OFF-W1', price: '100.0000', member_price: null, status: true, total_seats: 10, reserved_seats: 0 });

addProcessor('cartItemVariantLoaderFunction', () => async (productId, variantId) =>
  variants.find((v) => (variantId ? v.product_variant_id === variantId : false)) ?? null
);

function adminCart(extra = {}) {
  return createNewCart({ created_by_admin: true, payment_method: 'manual', ...extra });
}

function register(variantId, membershipNumber = null) {
  return {
    first_name: 'Lou',
    last_name: 'Peeters',
    product_variant_id: variantId,
    extraData: membershipNumber ? { membership_number: membershipNumber } : undefined
  };
}

describe('admin cart (ADR-0010)', () => {
  it('accepts the manual payment method, which a storefront cart refuses', async () => {
    const cart = await adminCart();
    expect(cart.getData('payment_method')).toEqual('manual');
    expect(cart.getErrors().payment_method).toBeUndefined();

    const storefront = await createNewCart({ payment_method: 'manual' });
    expect(storefront.getData('payment_method')).toBeNull();
    expect(storefront.getErrors().payment_method).toBeDefined();
  });

  it('charges the price the organiser typed, and works out tax from it', async () => {
    const cart = await adminCart();
    const item = await cart.addItem(CAMP, 1, register(2002));
    expect(item.getData('final_price')).toEqual(230);

    await item.setData('price_override', 180);
    await cart.setData('items', cart.getItems(), true);
    expect(item.getData('final_price')).toEqual(180);
    expect(item.getData('tax_amount')).toEqual(18);
    expect(cart.getData('sub_total')).toEqual(180);
    expect(cart.getData('grand_total')).toEqual(198);
  });

  it('allows a free place (price 0)', async () => {
    const cart = await adminCart();
    const item = await cart.addItem(CAMP, 1, register(2002));
    await item.setData('price_override', 0);
    await cart.setData('items', cart.getItems(), true);
    expect(item.getData('final_price')).toEqual(0);
    expect(cart.getData('grand_total')).toEqual(0);
  });

  it('gives the member price for a membership number unless the price is overwritten', async () => {
    const cart = await adminCart();
    const item = await cart.addItem(CAMP, 1, register(2001, 'WWSV-12'));
    expect(item.getData('final_price')).toEqual(210);
    await item.setData('price_override', 150);
    expect(item.getData('final_price')).toEqual(150);
  });

  it('ignores a price override on a storefront cart', async () => {
    const cart = new Cart({ status: 1 });
    const item = await cart.addItem(CAMP, 1, register(2002));
    await item.setData('price_override', 1);
    expect(item.getData('final_price')).toEqual(230);
  });

  it("doesn't block a full variant, which a storefront cart does", async () => {
    const cart = await adminCart();
    const item = await cart.addItem(CAMP, 1, register(2001));
    expect(item.hasError()).toBe(false);

    const storefront = new Cart({ status: 1 });
    await expect(storefront.addItem(CAMP, 1, register(2001))).rejects.toThrow();
  });

  it("doesn't block a product that is switched off, which a storefront cart does", async () => {
    const cart = await adminCart();
    const item = await cart.addItem(SWITCHED_OFF, 1, register(2011));
    expect(item.hasError()).toBe(false);

    const storefront = new Cart({ status: 1 });
    await expect(storefront.addItem(SWITCHED_OFF, 1, register(2011))).rejects.toThrow('out of stock');
  });

  it('never applies a coupon', async () => {
    const cart = await adminCart({ coupon: 'ten_percent_discount_to_entire_order' });
    await cart.addItem(CAMP, 1, register(2002));
    expect(cart.getData('coupon')).toBeNull();
    expect(cart.getData('discount_amount')).toEqual(0);
  });
});
