import { getConfig } from '../../../../lib/util/getConfig.js';
import { getValueSync } from '../../../../lib/util/registry.js';
import type { CartContext, ItemContext } from '../../../checkout/services/cart/fields/types.js';
import { toPrice } from '../../../checkout/services/toPrice.js';
import {
  AppliedAutomaticDiscount,
  AutomaticDiscountRule,
  calculateAutomaticDiscounts
} from './calculateAutomaticDiscounts.js';
import type { DiscountLine } from './conditions.js';

// Works out the automatic discounts of a cart (ADR-0016) and puts each line's
// share in its `automatic_discount_amount`. The loaders are registry values
// (registered in the promotion bootstrap) so unit tests can replace them;
// without them nothing is discounted.

export type AutomaticDiscountLoader = () => Promise<AutomaticDiscountRule[]>;
/** For each variant and attribute, the option it has: rows of { variant_id, attribute_id, option_id }. */
export type VariantOptionLoader = (
  attributeIds: number[],
  variantIds: number[]
) => Promise<Array<{ variant_id: number; attribute_id: number; option_id: number | null }>>;

/** Today as YYYY-MM-DD in the shop's timezone. */
export function todayInShopTimezone(now: Date = new Date()): string {
  const timeZone = getConfig('shop.timezone', 'UTC') as string;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now);
}

function participantKey(registration: Record<string, any>): string | null {
  if (registration.participantId) {
    return `participant:${registration.participantId}`;
  }
  const first = String(registration.firstName ?? '').trim().toLowerCase();
  const last = String(registration.lastName ?? '').trim().toLowerCase();
  return first || last ? `name:${first}|${last}` : null;
}

function linePrice(item: ItemContext): number {
  return Number(
    getConfig('pricing.tax.price_including_tax', false)
      ? item.getData('line_total_incl_tax')
      : item.getData('line_total')
  ) || 0;
}

/** The registration line as the conditions see it, or null when it can't get an automatic discount. */
async function toDiscountLine(item: ItemContext): Promise<DiscountLine | null> {
  const registrations = item.getData('registrations');
  if (!Array.isArray(registrations) || registrations.length === 0) {
    return null;
  }
  const product = await item.getProduct();
  if (!product?.manage_registrations) {
    return null;
  }
  const variantId = item.getData('product_variant_id');
  return {
    id: item.getId() as string,
    price: linePrice(item),
    participant: participantKey(registrations[0]),
    variantId: variantId ? Number(variantId) : null
  };
}

async function setLineAmount(item: ItemContext, amount: number) {
  if (Number(item.getData('automatic_discount_amount')) !== amount) {
    await item.setData('automatic_discount_amount', amount);
  }
}

export async function applyAutomaticDiscounts(cart: CartContext): Promise<AppliedAutomaticDiscount[]> {
  const items = cart.getItems();
  const loadRules = getValueSync('automaticDiscountLoaderFunction', null as any) as AutomaticDiscountLoader | null;

  // Admin orders never get one: the organiser types the price (ADR-0010).
  if (cart.getData('created_by_admin') === true || !loadRules || items.length === 0) {
    await Promise.all(items.map((item) => setLineAmount(item, 0)));
    return [];
  }

  const rules = await loadRules();
  const lines = (await Promise.all(items.map(toDiscountLine))).filter((l): l is DiscountLine => l !== null);

  const attributeIds = [
    ...new Set(
      rules.flatMap((rule) =>
        rule.conditions.flatMap((c) => (c.type === 'same_variant_attribute' ? [c.attributeId] : []))
      )
    )
  ];
  const variantIds = [...new Set(lines.flatMap((l) => (l.variantId ? [l.variantId] : [])))];
  const options = new Map<string, number | null>();
  const loadOptions = getValueSync('variantAttributeOptionLoaderFunction', null as any) as VariantOptionLoader | null;
  if (loadOptions && attributeIds.length > 0 && variantIds.length > 0) {
    (await loadOptions(attributeIds, variantIds)).forEach((row) => {
      options.set(`${row.attribute_id}:${row.variant_id}`, row.option_id === null ? null : Number(row.option_id));
    });
  }

  const result = calculateAutomaticDiscounts(lines, rules, {
    today: todayInShopTimezone(),
    optionOf: (attributeId, variantId) => options.get(`${attributeId}:${variantId}`) ?? null
  });

  for (const item of items) {
    await setLineAmount(item, Number(toPrice(result.lineAmounts.get(item.getId() as string) ?? 0)));
  }
  return result.applied;
}
