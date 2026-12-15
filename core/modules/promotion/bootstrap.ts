import { select } from '@evershop/postgres-query-builder';
import { pool } from '../../lib/postgres/connection.js';
import { defaultPaginationFilters } from '../../lib/util/defaultPaginationFilters.js';
import { hookBefore } from '../../lib/util/hookable.js';
import { addProcessor } from '../../lib/util/registry.js';
import {
  automaticDiscountsUsingAttribute,
  toAutomaticDiscountRule
} from './services/automaticDiscount/automaticDiscountService.js';
import { registerCartItemPromotionFields } from './services/registerCartItemPromotionFields.js';
import { registerCartPromotionFields } from './services/registerCartPromotionFields.js';
import { registerDefaultCalculators } from './services/registerDefaultCalculators.js';
import { registerDefaultCouponCollectionFilters } from './services/registerDefaultCouponCollectionFilters.js';
import { registerDefaultValidators } from './services/registerDefaultValidators.js';

export default (): void => {
  addProcessor(
    'couponLoaderFunction',
    () => {
      return async (couponCode: any) => {
        const coupon = await select()
          .from('coupon')
          .where('coupon', '=', couponCode)
          .load(pool);

        return coupon;
      };
    },
    0
  );

  // Automatic discounts (ADR-0016): the enabled ones, and the options of the
  // variants in a cart for the attributes their conditions group by.
  addProcessor(
    'automaticDiscountLoaderFunction',
    () => async () => {
      const query = select().from('automatic_discount');
      query.where('status', '=', true);
      query.orderBy('automatic_discount_id', 'ASC');
      const rows = await query.execute(pool);
      return rows.map(toAutomaticDiscountRule);
    },
    0
  );

  addProcessor(
    'variantAttributeOptionLoaderFunction',
    () => async (attributeIds: number[], variantIds: number[]) =>
      select('variant_id', 'attribute_id', 'option_id')
        .from('variant_attribute_value')
        .where('attribute_id', 'IN', attributeIds)
        .and('variant_id', 'IN', variantIds)
        .execute(pool),
    0
  );

  // A variant attribute an automatic discount groups by can't be deleted:
  // the discount the organiser promised would quietly stop applying.
  hookBefore('deleteAttributeData', async function refuseAttributeInUse(this: any) {
    const attribute = this?.attribute;
    if (!attribute) return;
    const names = await automaticDiscountsUsingAttribute(attribute.attribute_id);
    if (names.length > 0) {
      throw new Error(
        `The attribute "${attribute.attribute_name}" is used by the automatic discount${names.length === 1 ? '' : 's'} ${names.map((n) => `"${n}"`).join(', ')}`
      );
    }
  });

  addProcessor('cartFields', registerCartPromotionFields, 0);

  addProcessor('cartItemFields', registerCartItemPromotionFields, 11);

  addProcessor('couponValidatorFunctions', registerDefaultValidators);

  addProcessor('discountCalculatorFunctions', registerDefaultCalculators);

  addProcessor(
    'couponCollectionFilters',
    registerDefaultCouponCollectionFilters,
    1
  );

  addProcessor(
    'couponCollectionFilters',
    (filters: any[]) => [...filters, ...defaultPaginationFilters],
    2
  );
};