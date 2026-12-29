import type { Pool } from 'pg';
import { isProductInStock } from '../../../../services/product/productStock.js';

interface Product {
  productId: number;
  stockAvailability: boolean;
  manageStock: boolean;
}

interface Context {
  pool: Pool;
}

export default {
  Product: {
    inventory: (product: Product) => product
  },
  Inventory: {
    isInStock: (inventory: Product, _: unknown, { pool }: Context) =>
      isProductInStock(pool, inventory.productId)
  }
};
