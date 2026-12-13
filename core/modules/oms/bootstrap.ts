import config from 'config';
import { defaultPaginationFilters } from '../../lib/util/defaultPaginationFilters.js';
import { hookAfter } from '../../lib/util/hookable.js';
import { merge } from '../../lib/util/merge.js';
import { addProcessor } from '../../lib/util/registry.js';
import registerDefaultOrderCollectionFilters from './services/registerDefaultOrderCollectionFilters.js';
import {
  addOrderActivity,
  PAID_PAYMENT_STATUSES,
  REFUND_PAYMENT_STATUSES
} from './services/paymentStatuses.js';
import { releaseCancelledOrder } from './services/releaseCancelledOrder.js';
import {
  changeOrderStatus,
  resolveOrderStatus
} from './services/updateOrderStatus.js';

export default (): void => {
  addProcessor('configurationSchema', (schema: Record<string, any>) => {
    merge(schema, {
      properties: {
        oms: {
          type: 'object',
          properties: {
            order: {
              type: 'object',
              properties: {
                shipmentStatus: {
                  type: 'object',
                  patternProperties: {
                    '^[a-zA-Z_]+$': {
                      type: 'object',
                      properties: {
                        name: { type: 'string' },
                        badge: { type: 'string' },
                        progress: { type: 'string' },
                        isDefault: { type: 'boolean' },
                        isCancelable: { type: 'boolean' }
                      },
                      required: ['name', 'badge', 'progress']
                    }
                  },
                  additionalProperties: false
                },
                paymentStatus: {
                  type: 'object',
                  patternProperties: {
                    '^[a-zA-Z_]+$': {
                      type: 'object',
                      properties: {
                        name: { type: 'string' },
                        badge: { type: 'string' },
                        progress: { type: 'string' },
                        isDefault: { type: 'boolean' },
                        isCancelable: { type: 'boolean' }
                      },
                      required: ['name', 'badge', 'progress']
                    }
                  },
                  additionalProperties: false
                },
                status: {
                  type: 'object',
                  properties: {
                    new: {
                      type: 'object',
                      properties: {
                        name: { type: 'string' },
                        badge: { type: 'string' },
                        progress: { type: 'string' },
                        isDefault: { type: 'boolean' },
                        next: {
                          type: 'array',
                          items: { type: 'string' }
                        }
                      },
                      required: ['name', 'badge', 'progress']
                    },
                    processing: {
                      type: 'object',
                      properties: {
                        name: { type: 'string' },
                        badge: { type: 'string' },
                        progress: { type: 'string' },
                        next: {
                          type: 'array',
                          items: { type: 'string' }
                        }
                      },
                      required: ['name', 'badge', 'progress']
                    },
                    completed: {
                      type: 'object',
                      properties: {
                        name: { type: 'string' },
                        badge: { type: 'string' },
                        progress: { type: 'string' },
                        next: {
                          type: 'array',
                          items: { type: 'string' }
                        }
                      },
                      required: ['name', 'badge', 'progress']
                    },
                    canceled: {
                      type: 'object',
                      properties: {
                        name: { type: 'string' },
                        badge: { type: 'string' },
                        progress: { type: 'string' },
                        next: {
                          type: 'array',
                          items: { type: 'string' }
                        }
                      },
                      required: ['name', 'badge', 'progress']
                    },
                    closed: {
                      type: 'object',
                      properties: {
                        name: { type: 'string' },
                        badge: { type: 'string' },
                        progress: { type: 'string' },
                        next: {
                          type: 'array',
                          items: { type: 'string' }
                        }
                      },
                      required: ['name', 'badge', 'progress']
                    }
                  },
                  additionalProperties: true
                },
                psoMapping: {
                  type: 'object',
                  patternProperties: {
                    '^[a-zA-Z_*]+:[a-zA-Z_*]+$': {
                      type: 'string'
                    }
                  },
                  additionalProperties: false
                },
                reStockAfterCancellation: {
                  type: 'boolean'
                }
              },
              required: ['shipmentStatus', 'paymentStatus'],
              additionalProperties: false
            },
            carriers: {
              type: 'object',
              additionalProperties: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  trackingUrl: { type: 'string' }
                },
                required: ['name']
              }
            }
          }
        }
      }
    });

    return schema;
  });

  const defaultOrderConfig = {
    order: {
      shipmentStatus: {
        pending: {
          name: 'Pending',
          badge: 'default',
          progress: 'incomplete',
          isDefault: true
        },
        processing: {
          name: 'Processing',
          badge: 'default',
          progress: 'incomplete',
          isDefault: false
        },
        shipped: {
          name: 'Shipped',
          badge: 'attention',
          progress: 'complete'
        },
        delivered: {
          name: 'Delivered',
          badge: 'success',
          progress: 'complete',
          isCancelable: false
        },
        canceled: {
          name: 'Canceled',
          badge: 'critical',
          progress: 'complete',
          isCancelable: false
        },
        // An order with only camp registrations: nothing to ship
        not_required: {
          name: 'No shipment',
          badge: 'success',
          progress: 'complete'
        }
      },
      paymentStatus: {
        pending: {
          name: 'Pending',
          badge: 'default',
          progress: 'incomplete',
          isDefault: true,
          isCancelable: true
        },
        paid: {
          name: 'Paid',
          badge: 'success',
          progress: 'complete',
          isCancelable: false
        },
        canceled: {
          name: 'Canceled',
          badge: 'critical',
          progress: 'complete',
          isCancelable: true
        },
        // A refunded order was paid: it is refunded further, never
        // cancelled (GLOSSARY: Cancelled order). A refund doesn't change the
        // order status (#273). Here rather than in a payment module: Stripe,
        // Mollie and offline refunds all set them (#272).
        refunded: {
          name: 'Refunded',
          badge: 'critical',
          progress: 'complete',
          isCancelable: false
        },
        partial_refunded: {
          name: 'Partial Refunded',
          badge: 'critical',
          progress: 'incomplete',
          isCancelable: false
        }
      },
      status: {
        new: {
          name: 'New',
          badge: 'default',
          progress: 'incomplete',
          isDefault: true,
          next: ['processing', 'canceled']
        },
        processing: {
          name: 'Processing',
          badge: 'default',
          progress: 'incomplete',
          next: ['completed', 'canceled']
        },
        // Paid in full; it stays completed when money is refunded (#273)
        completed: {
          name: 'Completed',
          badge: 'success',
          progress: 'complete',
          next: []
        },
        canceled: {
          name: 'Canceled',
          badge: 'critical',
          progress: 'complete',
          next: []
        },
        // No longer set (#273): a refund only changes the payment status.
        // Kept so orders closed before still show a label.
        closed: {
          name: 'Closed',
          badge: 'default',
          progress: 'complete',
          next: []
        }
      },
      psoMapping: {
        'pending:pending': 'new',
        'pending:*': 'processing',
        'paid:*': 'processing',
        'paid:delivered': 'completed',
        'pending:not_required': 'new',
        'paid:not_required': 'completed',
        // A cancelled payment always cancels the order (GLOSSARY: Cancelled
        // order), also when there is nothing to ship (#273)
        'canceled:*': 'canceled'
      },
      reStockAfterCancellation: true
    },
    carriers: {
      default: {
        name: 'Default'
      },
      fedex: {
        name: 'FedEx',
        trackingUrl: 'https://www.fedex.com/fedextrack/?trknbr={trackingNumber}'
      },
      usps: {
        name: 'USPS',
        trackingUrl:
          'https://tools.usps.com/go/TrackConfirmAction?qtc_tLabels1={trackingNumber}'
      },
      ups: {
        name: 'UPS',
        trackingUrl:
          'https://www.ups.com/track?loc=en_US&tracknum={trackingNumber}'
      }
    }
  };

  config.util.setModuleDefaults('oms', defaultOrderConfig);

  addProcessor(
    'orderCollectionFilters',
    registerDefaultOrderCollectionFilters,
    1
  );

  addProcessor(
    'orderCollectionFilters',
    (filters: any[]) => [...filters, ...defaultPaginationFilters],
    2
  );

  // How the order status follows its payment and shipment status (#273,
  // GLOSSARY "Orders"):
  // - a cancelled order is final, and so is an order closed before #273:
  //   nothing changes its status. Payment arriving for a cancelled order is
  //   logged for the organiser to refund;
  // - a refund, full or partial, only changes the payment status;
  // - a failed payment leaves the order new (the customer may retry) and is
  //   logged.
  hookAfter(
    'changePaymentStatus',
    async (order: any, orderId: any, status: any, connection: any) => {
      if (order.status === 'canceled' || order.status === 'closed') {
        if (order.status === 'canceled' && PAID_PAYMENT_STATUSES.includes(status)) {
          await addOrderActivity(
            orderId,
            'Payment received on a cancelled order: refund it.',
            connection
          );
        }
        return;
      }
      if (REFUND_PAYMENT_STATUSES.includes(status)) {
        return;
      }
      if (status === 'failed') {
        await addOrderActivity(orderId, 'Payment failed. The customer may try again.', connection);
      }

      const orderStatus = resolveOrderStatus(status, order.shipment_status);
      await changeOrderStatus(orderId, orderStatus, connection);
    }
  );

  hookAfter(
    'changeShipmentStatus',
    async (order: any, orderId: any, status: any, connection: any) => {
      if (order.status === 'canceled' || order.status === 'closed') {
        return;
      }

      // A refunded order was paid: it ships like a paid one
      const paymentStatus = REFUND_PAYMENT_STATUSES.includes(order.payment_status)
        ? 'paid'
        : order.payment_status;
      const orderStatus = resolveOrderStatus(paymentStatus, status);
      await changeOrderStatus(orderId, orderStatus, connection);
    }
  );

  // An order that becomes cancelled, whoever cancels it, gives back its
  // seats and cancels its registrations (GLOSSARY: Cancelled order)
  hookAfter(
    'updateOrderStatus',
    async (_result: any, orderId: any, status: any, connection: any) => {
      if (status === 'canceled') {
        await releaseCancelledOrder(orderId, connection);
      }
    }
  );
};
