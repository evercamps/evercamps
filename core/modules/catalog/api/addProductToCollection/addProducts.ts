import {
  commit,
  insertOnUpdate,
  rollback,
  select,
  startTransaction
} from '@evershop/postgres-query-builder';
import { error } from '../../../../lib/log/logger.js';
import { getConnection } from '../../../../lib/postgres/connection.js';
import {
  INTERNAL_SERVER_ERROR,
  INVALID_PAYLOAD,
  OK
} from '../../../../lib/util/httpStatus.js';
import type { EvercampsRequest } from '../../../../types/request.js';
import type { EvercampsResponse } from '../../../../types/response.js';

interface Params {
  collection_id: string;
}

interface Body {
  product_id: string;
}

interface Collection {
  collection_id: number;
  uuid: string;
}

interface Product {
  product_id: number;
  uuid: string;
}

export default async function addProductToCollection(
  request: EvercampsRequest,
  response: EvercampsResponse,
  _next: () => void
): Promise<void> {
  const { collection_id } = request.params;
  const { product_id } = request.body;

  const connection = await getConnection();
  await startTransaction(connection);

  try {
    // Check if the collection exists
    const collection = (await select()
      .from('collection')
      .where('uuid', '=', collection_id)
      .load(connection)) as Collection | null;

    if (!collection) {
      response.status(INVALID_PAYLOAD);
      response.json({
        success: false,
        message: 'Collection does not exist'
      });
      await rollback(connection);
      return;
    }

    // Check if the product exists
    const product = (await select()
      .from('product')
      .where('uuid', '=', product_id)
      .load(connection)) as Product | null;

    if (!product) {
      response.status(INVALID_PAYLOAD);
      response.json({
        success: false,
        message: 'Product does not exist'
      });
      await rollback(connection);
      return;
    }

    await insertOnUpdate('product_collection', ['collection_id', 'product_id'])
      .given({
        collection_id: collection.collection_id,
        product_id: product.product_id
      })
      .execute(connection);

    await commit(connection);

    response.status(OK);
    response.json({
      success: true,
      data: {
        product_id: product.product_id,
        collection_id: collection.collection_id
      }
    });
  } catch (e) {
    await rollback(connection);

    error(e);

    response.status(INTERNAL_SERVER_ERROR);
    response.json({
      success: false,
      message: e instanceof Error ? e.message : String(e)
    });
  }
}