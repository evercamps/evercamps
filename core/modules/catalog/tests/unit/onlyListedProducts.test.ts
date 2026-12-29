import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { select } from '@evershop/postgres-query-builder';

// #261: which products a storefront list shows

const settings: Record<string, unknown> = {};
jest.unstable_mockModule('../../../../lib/util/getConfig.js', () => ({
  getConfig: (path: string, defaultValue: unknown) => (path in settings ? settings[path] : defaultValue)
}));
const { onlyListedProducts, PRODUCT_HAS_PLACES, PRODUCT_IS_OFFERED } = await import(
  '../../services/product/productStock.js'
);

async function listSql(): Promise<string> {
  const query = select('product.product_id').from('product');
  query.where('product.status', '=', 1);
  onlyListedProducts(query);
  return (query as any).sql();
}

beforeEach(() => {
  delete settings['catalog.showOutOfStockProduct'];
});

describe('onlyListedProducts', () => {
  it('lists sold-out products by default, but only products still offered', async () => {
    const sql = await listSql();
    expect(sql).toContain(`AND ${PRODUCT_IS_OFFERED}`);
    expect(sql).not.toContain(PRODUCT_HAS_PLACES);
  });

  it('leaves out sold-out products when catalog.showOutOfStockProduct is false', async () => {
    settings['catalog.showOutOfStockProduct'] = false;
    const sql = await listSql();
    expect(sql).toContain(`AND ${PRODUCT_IS_OFFERED}`);
    expect(sql).toContain(`AND ${PRODUCT_HAS_PLACES}`);
  });
});
