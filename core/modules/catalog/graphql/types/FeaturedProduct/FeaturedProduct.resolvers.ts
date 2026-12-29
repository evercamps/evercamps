import { select } from '@evershop/postgres-query-builder';
import { camelCase } from '../../../../../lib/util/camelCase.js';
import { onlyListedProducts } from '../../../services/product/productStock.js';
import type { Pool } from 'pg';

interface Context {
  pool: Pool;
}

export default {
  Query: {
    featuredProducts: async (
      _: unknown,
      { limit = 4 }: { limit?: number },
      { pool }: Context
    ) => {
      const query = select('product.product_id')
        .select('product.sku')
        .select('product.price')
        .select('product_description.product_description_id')
        .select('product_description.name')
        .select('product_description.url_key')
        .select('product.image')
        .select('SUM(cart_item.qty)', 'soldQty')
        .from('product');

      query
        .leftJoin('product_description')
        .on(
          'product.product_id',
          '=',
          'product_description.product_description_product_id'
        );

      query
        .innerJoin('product_inventory')
        .on(
          'product.product_id',
          '=',
          'product_inventory.product_inventory_product_id'
        );

      query
        .leftJoin('cart_item')
        .on('cart_item.product_id', '=', 'product.product_id');

      query.where('product.status', '=', 1);
      query.andWhere('product.visibility', '=', 1);

      onlyListedProducts(query);

      query.groupBy(
        'product.product_id',
        'product_description.product_description_id'
      );

      query.orderBy('SUM(cart_item.qty)', 'desc');
      query.limit(0, Number.parseInt(String(limit), 10));

      const products = await query.execute(pool);

      return products.map((product) => camelCase(product));
    }
  }
};