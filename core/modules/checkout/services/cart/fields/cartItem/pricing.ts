import { getConfig } from '../../../../../../lib/util/getConfig.js';
import { calculateTaxAmount } from '../../../../../../modules/tax/services/calculateTaxAmount.js';
import { isMemberLine, linePrice } from '../../../../../camp/services/membership.js';
import { memberPricesEnabled } from '../../../../../camp/services/memberPricesSetting.js';
import { toPrice } from '../../../toPrice.js';
import { priceOverrideOf } from './admin.js';
import type { ItemContext, ItemField } from '../types.js';

// Catalog price of the item: the variant's price when the item has a variant
// (the default variant mirrors the product price), otherwise the product's.
// A line whose registration has a membership number pays the variant's
// member price, when it has one (ADR-0006) and member prices are switched on
// in Camp settings (#210).
// On a cart the admin builds, the organiser may overwrite the price (0 for a
// free place); tax is then worked out from it the same way (ADR-0010).
async function catalogPrice(item: ItemContext): Promise<number> {
  const override = priceOverrideOf(item);
  if (override !== null) {
    return override;
  }
  const variant = await item.getVariant();
  if (variant) {
    const ownMemberPrice = variant.member_price ?? null;
    const memberPrice =
      ownMemberPrice !== null && (await memberPricesEnabled()) ? ownMemberPrice : null;
    return linePrice(variant.price, memberPrice, item.getData('registrations'));
  }
  return parseFloat((await item.getProduct()).price);
}

// The price the line would cost without a membership: the variant's normal
// price (or the product's). Shown struck through next to the member price.
async function regularCatalogPrice(item: ItemContext): Promise<number> {
  const variant = await item.getVariant();
  if (variant) {
    return linePrice(variant.price, null, null);
  }
  return parseFloat((await item.getProduct()).price);
}

// Whether the line pays its variant's member price (ADR-0006, #210).
// When admin price overrides land (ADR-0010, branch 227), a line with an
// override must not count as paying the member price.
async function paysMemberPrice(item: ItemContext): Promise<boolean> {
  const variant = await item.getVariant();
  if (!variant || variant.member_price === null || variant.member_price === undefined) {
    return false;
  }
  if (!(await memberPricesEnabled())) {
    return false;
  }
  return isMemberLine(item.getData('registrations'));
}

// A catalog price split into excl. / incl. tax, the same way as product_price
function exclTax(item: ItemContext, price: number): ReturnType<typeof toPrice> {
  if (getConfig('pricing.tax.price_including_tax', false)) {
    return toPrice(price - calculateTaxAmount(item.getData('tax_percent'), price, 1, true));
  }
  return toPrice(price);
}

function inclTax(item: ItemContext, price: number): ReturnType<typeof toPrice> {
  if (getConfig('pricing.tax.price_including_tax', false)) {
    return toPrice(price);
  }
  const excl = Number(exclTax(item, price));
  return toPrice(excl + calculateTaxAmount(item.getData('tax_percent'), excl, 1));
}

export const pricingFields: ItemField[] = [
  {
    key: 'member_price_applied',
    resolvers: [
      async function(this: ItemContext) {
        return paysMemberPrice(this);
      }
    ],
    dependencies: ['product_id', 'product_variant_id', 'registrations']
  },
  {
    key: 'regular_price',
    resolvers: [
      async function(this: ItemContext) {
        return exclTax(this, await regularCatalogPrice(this));
      }
    ],
    dependencies: ['product_id', 'product_variant_id', 'tax_percent']
  },
  {
    key: 'regular_price_incl_tax',
    resolvers: [
      async function(this: ItemContext) {
        return inclTax(this, await regularCatalogPrice(this));
      }
    ],
    dependencies: ['product_id', 'product_variant_id', 'tax_percent']
  },
  {
    key: 'product_price',
    resolvers: [
      async function(this: ItemContext) {
        const price = await catalogPrice(this);
        const catalogPriceInclTax = getConfig('pricing.tax.price_including_tax', false);
        if (catalogPriceInclTax) {
          const taxAmount = calculateTaxAmount(
            this.getData('tax_percent'),
            price,
            1,
            true
          );
          return toPrice(price - taxAmount);
        }
        return toPrice(price);
      }
    ],
    dependencies: ['product_id', 'product_variant_id', 'tax_percent', 'registrations', 'price_override']
  },
  {
    key: 'product_price_incl_tax',
    resolvers: [
      async function(this: ItemContext) {
        const catalogPriceInclTax = getConfig('pricing.tax.price_including_tax', false);
        if (catalogPriceInclTax) {
          return toPrice(await catalogPrice(this));
        }
        const taxAmount = calculateTaxAmount(
          this.getData('tax_percent'),
          this.getData('product_price'),
          1
        );
        return toPrice(this.getData('product_price') + taxAmount);
      }
    ],
    dependencies: ['product_variant_id', 'product_price', 'tax_percent', 'registrations', 'price_override']
  },
  {
    key: 'final_price',
    resolvers: [
      async function(this: ItemContext) {
        return this.getData('product_price'); // TODO This price should include the custom option price
      }
    ],
    dependencies: ['product_price']
  },
  {
    key: 'final_price_incl_tax',
    resolvers: [
      async function(this: ItemContext) {
        return this.getData('product_price_incl_tax');
      }
    ],
    dependencies: ['product_price_incl_tax']
  },
  {
    key: 'line_total',
    resolvers: [
      async function(this: ItemContext) {
        return this.getData('final_price') * this.getData('qty');
      }
    ],
    dependencies: ['final_price', 'qty']
  },
  {
    key: 'line_total_incl_tax',
    resolvers: [
      async function(this: ItemContext) {
        return this.getData('final_price_incl_tax') * this.getData('qty');
      }
    ],
    dependencies: ['final_price_incl_tax', 'qty']
  }
];
