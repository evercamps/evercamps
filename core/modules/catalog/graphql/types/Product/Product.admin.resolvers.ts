import { buildUrl } from '../../../../../lib/router/buildUrl.js';
import { listDisplayOrderProducts } from '../../../services/product/displayOrder.js';

interface Product {
  uuid: string;
}

export default {
  Query: {
    displayOrderProducts: async (_: unknown, __: unknown, { pool }: { pool: any }) =>
      listDisplayOrderProducts(pool)
  },
  Product: {
    editUrl: (product: Product): string =>
      buildUrl('productEdit', { id: product.uuid }),

    updateApi: (product: Product): string =>
      buildUrl('updateProduct', { id: product.uuid }),

    deleteApi: (product: Product): string =>
      buildUrl('deleteProduct', { id: product.uuid })
  }
};