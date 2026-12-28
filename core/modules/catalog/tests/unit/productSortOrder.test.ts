import { describe, expect, it } from '@jest/globals';
import { select } from '@evershop/postgres-query-builder';
import {
  breakTiesNewestFirst,
  orderByDefault
} from '../../services/productSortOrder.js';

// The display order (GLOSSARY "Display order", ADR-0017).
async function orderOf(build: (query: any) => void): Promise<string> {
  const query = select().from('product');
  breakTiesNewestFirst(query);
  build(query);
  const sql: string = await query.sql();
  return sql.slice(sql.indexOf('ORDER BY'));
}

describe('product sort order', () => {
  it('lists the storefront by display order, newest first on ties', async () => {
    expect(await orderOf((q) => orderByDefault(q, false))).toBe(
      'ORDER BY "product"."display_order" ASC, "product"."product_id" DESC'
    );
  });

  it('lists the admin newest first, without a second column', async () => {
    expect(await orderOf((q) => orderByDefault(q, true))).toBe(
      'ORDER BY "product"."product_id" DESC'
    );
  });

  it('keeps the tie-break when another column is sorted and its direction flipped', async () => {
    expect(
      await orderOf((q) => {
        orderByDefault(q, false);
        q.orderBy('product.price');
        q.orderDirection('DESC');
      })
    ).toBe('ORDER BY "product"."price" DESC, "product"."product_id" DESC');
  });

  it('keeps the tie-break on a cloned query', async () => {
    const query = select().from('product');
    breakTiesNewestFirst(query);
    orderByDefault(query, false);
    const sql: string = await query.clone().sql();
    expect(sql).toContain(
      'ORDER BY "product"."display_order" ASC, "product"."product_id" DESC'
    );
  });

  it('drops the order entirely once it is removed, as for the total count', async () => {
    const query = select().from('product');
    breakTiesNewestFirst(query);
    orderByDefault(query, false);
    query.removeOrderBy();
    expect(await query.sql()).not.toContain('ORDER BY');
  });
});
