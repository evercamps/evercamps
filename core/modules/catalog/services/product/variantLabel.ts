import { select } from '@evershop/postgres-query-builder';

// A variant has no name of its own: it is named by its options (variant
// attribute values), in attribute order, e.g. "Week 1 – zomer 2027". A variant
// without options has no name; it is shown by its product's name alone (the
// admin falls back to its sku). See GLOSSARY.md "Variant" and ADR-0013.

export const VARIANT_LABEL_SEPARATOR = ' – ';

/**
 * The name of a variant from its option texts (already in attribute order), or
 * null when it has none.
 */
export function variantLabel(optionTexts: (string | null | undefined)[]): string | null {
  return optionTexts.filter(Boolean).join(VARIANT_LABEL_SEPARATOR) || null;
}

/**
 * A product and one of its variants on one line: "Zomerkamp: Week 1 – zomer
 * 2027", or just the product name for a variant without a name.
 */
export function productAndVariant(
  productName: string | null | undefined,
  label: string | null | undefined
): string {
  return [productName, label].filter(Boolean).join(': ');
}

/**
 * SQL for the name of the variant whose id is in `variantIdColumn` (e.g.
 * "pv.product_variant_id"): its option texts joined in attribute order, or
 * NULL when it has none. For queries that select many variants at once.
 */
export function variantLabelSql(variantIdColumn: string): string {
  return `(SELECT string_agg(vl_ao.option_text, '${VARIANT_LABEL_SEPARATOR}' ORDER BY vl_vav.attribute_id)
    FROM variant_attribute_value vl_vav
    JOIN attribute_option vl_ao ON vl_ao.attribute_option_id = vl_vav.option_id
    WHERE vl_vav.variant_id = ${variantIdColumn})`;
}

/**
 * The names of several variants (see variantLabel), by variant id. A variant
 * without options, or that doesn't exist, maps to null.
 */
export async function getVariantLabels(
  pool: any,
  variantIds: (number | null | undefined)[]
): Promise<Map<number, string | null>> {
  const ids = [...new Set(variantIds.filter((id): id is number => !!id).map(Number))];
  const labels = new Map<number, string | null>(ids.map((id) => [id, null]));
  if (ids.length === 0) {
    return labels;
  }
  const optionQuery = select(
    'variant_attribute_value.variant_id',
    'variant_attribute_value.attribute_id',
    'attribute_option.option_text'
  ).from('variant_attribute_value');
  optionQuery
    .innerJoin('attribute_option')
    .on('attribute_option.attribute_option_id', '=', 'variant_attribute_value.option_id');
  optionQuery.where('variant_attribute_value.variant_id', 'IN', ids);
  const rows: { variant_id: number; attribute_id: number; option_text: string }[] =
    await optionQuery.execute(pool);
  rows.sort((a, b) => a.attribute_id - b.attribute_id);
  for (const id of ids) {
    labels.set(id, variantLabel(rows.filter((row) => row.variant_id === id).map((row) => row.option_text)));
  }
  return labels;
}

/**
 * The name of one variant (see variantLabel), or null when it has no options
 * or doesn't exist.
 */
export async function getVariantLabel(
  pool: any,
  variantId: number | null | undefined
): Promise<string | null> {
  if (!variantId) {
    return null;
  }
  return (await getVariantLabels(pool, [variantId])).get(Number(variantId)) ?? null;
}
