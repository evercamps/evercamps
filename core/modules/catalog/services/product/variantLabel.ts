import { select } from '@evershop/postgres-query-builder';

/**
 * How a variant is named wherever it is shown: its title, or else its option
 * texts joined ("Week 1 zomer 2027"), or else its sku.
 */
export function variantLabel(
  title: string | null | undefined,
  optionTexts: string[],
  sku: string
): string {
  return title || optionTexts.filter(Boolean).join(' / ') || sku;
}

/**
 * The label of one variant (see variantLabel), or null when it doesn't exist.
 */
export async function getVariantLabel(
  pool: any,
  variantId: number | null | undefined
): Promise<string | null> {
  if (!variantId) {
    return null;
  }
  const variant = await select('title', 'sku')
    .from('product_variant')
    .where('product_variant_id', '=', variantId)
    .load(pool);
  if (!variant) {
    return null;
  }

  const optionQuery = select('attribute_option.option_text').from(
    'variant_attribute_value'
  );
  optionQuery
    .innerJoin('attribute_option')
    .on(
      'attribute_option.attribute_option_id',
      '=',
      'variant_attribute_value.option_id'
    );
  optionQuery.where('variant_attribute_value.variant_id', '=', variantId);
  const options = await optionQuery.execute(pool);

  return variantLabel(
    variant.title,
    options.map((o: { option_text: string }) => o.option_text),
    variant.sku
  );
}
