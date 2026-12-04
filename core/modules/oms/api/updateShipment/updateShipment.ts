import {
  commit,
  insert,
  rollback,
  select,
  startTransaction,
  update
} from '@evershop/postgres-query-builder';
import type { Response, NextFunction } from 'express';
import { getConnection, pool } from '../../../../lib/postgres/connection.js';
import {
  INTERNAL_SERVER_ERROR,
  INVALID_PAYLOAD,
  OK
} from '../../../../lib/util/httpStatus.js';
import type { EvercampsRequest } from '../../../../types/request.js';

interface ShipmentParams {
  order_id: string;
  shipment_id: string;
}

interface ShipmentRequestBody {
  carrier?: string;
  tracking_number?: string;
}

interface EvercampsResponse extends Response {
  $body?: {
    data: unknown;
  };
}

export default async (
  request: EvercampsRequest,
  response: EvercampsResponse,
  next: NextFunction
) => {
  const connection = await getConnection();

  try {
    await startTransaction(connection);

    const { order_id, shipment_id } =
      request.params as unknown as ShipmentParams;

    const { carrier, tracking_number } =
      request.body as ShipmentRequestBody;

    const order = await select()
      .from('order')
      .where('uuid', '=', order_id)
      .load(connection);

    if (!order) {
      response.status(INVALID_PAYLOAD);
      response.json({
        error: {
          status: INVALID_PAYLOAD,
          message: 'Invalid order id'
        }
      });
      await rollback(connection);
      return;
    }

    const shipment = await select()
      .from('shipment')
      .where('uuid', '=', shipment_id)
      .load(connection);

    if (!shipment) {
      response.status(INVALID_PAYLOAD);
      response.json({
        error: {
          status: INVALID_PAYLOAD,
          message: 'Invalid shipment id'
        }
      });
      await rollback(connection);
      return;
    }

    await update('shipment')
      .given({
        carrier,
        tracking_number
      })
      .where('uuid', '=', shipment_id)
      .execute(connection);

    await insert('order_activity')
      .given({
        order_activity_order_id: order.order_id,
        comment: 'Shipment information updated',
        customer_notified: 0
      })
      .execute(connection);

    await commit(connection);

    const updatedShipment = await select()
      .from('shipment')
      .where('shipment_order_id', '=', order.order_id)
      .and('uuid', '=', shipment_id)
      .load(pool);

    response.status(OK);

    response.$body = {
      data: updatedShipment
    };

    next();
  } catch (e) {
    await rollback(connection);

    response.status(INTERNAL_SERVER_ERROR);
    response.json({
      error: {
        status: INTERNAL_SERVER_ERROR,
        message: e instanceof Error ? e.message : String(e)
      }
    });
  }
};