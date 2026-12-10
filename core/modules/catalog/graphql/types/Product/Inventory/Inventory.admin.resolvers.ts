import type { Pool } from 'pg';
import { getProductStock } from '../../../../services/product/productStock.js';

interface Inventory {
  qty?: number | null;
  productId: number;
}

interface Context {
  pool: Pool;
}

export default {
  Inventory: {
    qty: (inventory: Inventory): number => inventory.qty || 0,
    stock: (inventory: Inventory, _: unknown, { pool }: Context) =>
      getProductStock(pool, inventory.productId)
  }
};
