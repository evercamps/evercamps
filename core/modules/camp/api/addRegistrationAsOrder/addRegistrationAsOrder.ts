import type { NextFunction, Response } from 'express';
import { EvercampsRequest } from '../../../../types/request.js';
import {
  addRegistrationAsOrder,
  AdminRegistrationOrderError,
  CustomerChoice,
  OrderTarget
} from '../../services/adminRegistrationOrders/index.js';
import { respond, toId } from '../../services/adminRegistrationOrders/respond.js';

function customerChoice(body: Record<string, any>): CustomerChoice {
  const customer = body.customer ?? { type: 'participant' };
  if (customer.type === 'existing') {
    const customerId = toId(customer.customerId);
    if (!customerId) {
      throw new AdminRegistrationOrderError('INVALID_INPUT', 'Select a customer');
    }
    return { type: 'existing', customerId };
  }
  if (customer.type === 'new') {
    return {
      type: 'new',
      firstName: String(customer.firstName ?? ''),
      lastName: String(customer.lastName ?? ''),
      email: String(customer.email ?? ''),
      phone: customer.phone ?? null,
      address: customer.address ?? null
    };
  }
  return { type: 'participant' };
}

function target(body: Record<string, any>): OrderTarget {
  if (body.target?.type === 'open') {
    const orderId = toId(body.target.orderId);
    if (!orderId) {
      throw new AdminRegistrationOrderError('INVALID_INPUT', 'Select an open order');
    }
    return { type: 'open', orderId };
  }
  return { type: 'new' };
}

// POST /api/registration-orders: add a registration as an order (ADR-0010)
export default async (request: EvercampsRequest, response: Response, _next: NextFunction) => {
  await respond(response, async () => {
    const body = (request.body || {}) as Record<string, any>;
    const result = await addRegistrationAsOrder({
      participantId: toId(body.participantId) ?? 0,
      productId: toId(body.productId) ?? 0,
      variantId: toId(body.variantId),
      price: body.price,
      participantFields: body.participantFields ?? null,
      registrationFields: body.registrationFields ?? null,
      checkoutFields: body.checkoutFields ?? null,
      customer: customerChoice(body),
      customerPhone: body.customerPhone ?? null,
      target: target(body),
      paymentState: body.paymentState,
      notifyCustomer: body.notifyCustomer !== false
    });
    return {
      order: result.order,
      orderItemId: result.orderItemId,
      registrationId: result.registrationId,
      customerId: result.customer.customerId,
      warnings: result.warnings
    };
  });
};
