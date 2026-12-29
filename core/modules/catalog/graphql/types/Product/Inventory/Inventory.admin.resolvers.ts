import type { Pool } from 'pg';
import { getProductStock, getQuantityLeft } from '../../../../services/product/productStock.js';

interface Inventory {
  productId: number;
}

interface Context {
  pool: Pool;
}

export default {
  Inventory: {
    qty: (inventory: Inventory, _: unknown, { pool }: Context) =>
      getQuantityLeft(pool, inventory.productId),
    stock: (inventory: Inventory, _: unknown, { pool }: Context) =>
      getProductStock(pool, inventory.productId)
  }
};
