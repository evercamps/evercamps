import {
  commit,
  getConnection,
  insert,
  PoolClient,
  rollback,
  select,
  startTransaction,
  update
} from '@evershop/postgres-query-builder';
import { v4 as uuidv4 } from 'uuid';
import { pool } from '../../../lib/postgres/connection.js';
import { getConfig } from '../../../lib/util/getConfig.js';
import { hookable } from '../../../lib/util/hookable.js';
import { PaymentStatus, ShipmentStatus } from '../../../types/order.js';
import { resolveOrderStatus } from '../../oms/services/updateOrderStatus.js';
import { Cart } from './cart/Cart.js';
import { validateBeforeCreateOrder } from './orderValidator.js';
import { MEMBERSHIP_NUMBER_FIELD } from '../../camp/services/membership.js';
import { memberPricesEnabled } from '../../camp/services/memberPricesSetting.js';
import {
  answersForOrderLine,
  answersToReplace,
  fillEmptyParticipantAnswers,
  writeParticipantAnswers
} from '../../camp/services/participantFields/storage.js';
import { fieldsToAsk, getParticipantFieldDefinitions } from '../../camp/services/participantFields/fieldService.js';
import { loadFieldTarget } from '../../camp/services/participantFields/target.js';
import type { ParticipantFieldDefinition } from '../../camp/services/participantFields/definitions.js';
import {
  findCustomerParticipant,
  linkParticipantToCustomer
} from '../../camp/services/participant/customerParticipant.js';
import {
  OrderCustomer,
  resolveOrderCustomer
} from '../../customer/services/customer/resolveOrderCustomer.js';

async function disableCart(cartId: number, connection: PoolClient) {
  const cart = await update('cart')
    .given({ status: 0 })
    .where('cart_id', '=', cartId)
    .execute(connection);
  return cart;
}

function cleanName(value: unknown): string | null {
  const text = typeof value === 'string' ? value.trim() : '';
  return text === '' ? null : text;
}

/**
 * The customer name stored on the order: the billing name typed at checkout,
 * otherwise the cart's name (a logged-in customer, an admin order), otherwise
 * the customer's own name.
 */
async function orderCustomerName(
  billingName: string | null,
  cart: Cart,
  customer: OrderCustomer | undefined,
  connection: PoolClient
): Promise<string | null> {
  if (billingName) return billingName;
  const cartName = cleanName(cart.getData('customer_full_name'));
  if (cartName) return cartName;
  if (!customer) return null;
  const row = await select('full_name')
    .from('customer')
    .where('customer_id', '=', customer.customerId)
    .load(connection, false);
  return cleanName(row?.full_name);
}

async function saveOrder(
  cart: Cart,
  connection: PoolClient,
  context: { skipShippingValidation?: boolean; customer?: OrderCustomer } = {}
) {
  const { skipShippingValidation, customer } = context;
  const shipmentStatusList = getConfig(
    'oms.order.shipmentStatus',
    {}
  ) as Record<string, ShipmentStatus>;
  const paymentStatusList = getConfig(
    'oms.order.paymentStatus',
    {}
  ) as Record<string, PaymentStatus>;
  let defaultShipmentStatus;
  Object.keys(shipmentStatusList).forEach((key) => {
    if (shipmentStatusList[key].isDefault) {
      defaultShipmentStatus = key;
    }
  });

  let defaultPaymentStatus;
  Object.keys(paymentStatusList).forEach((key) => {
    if (paymentStatusList[key].isDefault) {
      defaultPaymentStatus = key;
    }
  });
  // Save the shipping address
  let shipAddrId = null;
  if (!skipShippingValidation) {
    const cartShippingAddress = await select()
    .from('cart_address')
    .where('cart_address_id', '=', cart.getData('shipping_address_id'))
    .load(connection);
    delete cartShippingAddress.uuid;
    const shipAddr = await insert('order_address')
      .given(cartShippingAddress)
      .execute(connection);
    shipAddrId = shipAddr.insertId;
  }  
  // Save the billing address. An order the organiser creates in the admin
  // may have none (ADR-0010).
  let billAddrId = null;
  let billingName: string | null = null;
  if (cart.getData('billing_address_id')) {
    const cartBillingAddress = await select()
      .from('cart_address')
      .where('cart_address_id', '=', cart.getData('billing_address_id'))
      .load(connection);
    delete cartBillingAddress.uuid;
    billingName = cleanName(cartBillingAddress.full_name);
    const billAddr = await insert('order_address')
      .given(cartBillingAddress)
      .execute(connection);
    billAddrId = billAddr.insertId;
  }

  const previous = await select('order_id')
    .from('order')
    .orderBy('order_id', 'DESC')
    .limit(0, 1)
    .execute(connection);

  // An order with only camp registrations has nothing to ship
  const shipmentStatus = skipShippingValidation
    ? 'not_required'
    : defaultShipmentStatus;
  const orderStatus = resolveOrderStatus(
    defaultPaymentStatus ?? '',
    shipmentStatus ?? ''
  );

  // Save order to DB
  const order = await insert('order')
    .given({
      ...cart.exportData(),
      // Every order has a customer (#222), also when booked without an account.
      customer_id: customer ? customer.customerId : cart.getData('customer_id'),
      // The name typed at checkout (the billing name), so a guest order has a
      // name too; the admin shows it when it differs from the customer's
      customer_full_name: await orderCustomerName(billingName, cart, customer, connection),
      uuid: uuidv4().replace(/-/g, ''),
      order_number:
        10000 + parseInt(previous[0] ? previous[0].order_id : 0, 10) + 1,
      // FIXME: Must be structured
      shipping_address_id: shipAddrId,
      billing_address_id: billAddrId,
      status: orderStatus,
      payment_status: defaultPaymentStatus,
      shipment_status: shipmentStatus
    })
    .execute(connection);
  return order;
}

function parseExtraData(raw: unknown): Record<string, string> {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try { return JSON.parse(raw); } catch { return {}; }
  }
  if (typeof raw === 'object') return raw as Record<string, string>;
  return {};
}

// Participant field answers (#225, ADR-0009): each answer the registration
// keeps fills the participant's answer (its column or the JSON store) only
// when that is still empty - the organiser's edits win. Identity and link
// columns are never touched.
async function fillEmptyParticipantFields(
  participantId: number,
  extraData: Record<string, string>,
  connection: PoolClient,
  definitions: ParticipantFieldDefinition[]
) {
  await fillEmptyParticipantAnswers(connection, participantId, extraData, definitions);
}

// A storefront registration for one of the customer's own participants
// (#244, ADR-0014) replaces the participant's answers to the fields asked for
// this camp: an asked field left empty clears its answer, a field not asked
// stays as it is. Within one order the last registration wins.
async function replaceParticipantFields(
  participantId: number,
  extraData: Record<string, string>,
  askedCodes: string[],
  connection: PoolClient,
  definitions: ParticipantFieldDefinition[]
) {
  await writeParticipantAnswers(connection, participantId, answersToReplace(extraData, askedCodes), definitions);
}

// Whether the participant belongs to the order's customer.
async function isOwnParticipant(
  connection: PoolClient,
  participantId: number,
  customer: OrderCustomer
): Promise<boolean> {
  const { rows } = await connection.query(
    `SELECT 1 FROM participant WHERE participant_id = $1 AND customer_id = $2`,
    [participantId, customer.customerId]
  );
  return rows.length > 0;
}

// Exported (with saveInventoryReservations) so the admin can append a line,
// priced through a cart, to an open order (ADR-0010).
export async function saveOrderItems(
  cart: Cart,
  orderId: number,
  connection: PoolClient,
  // The order's customer (#222): its participants belong to it (#216).
  customer: OrderCustomer
) {
  // While member prices are switched off, a membership number left in the
  // cart is not copied to the participant (#210).
  const copyMembershipNumber = await memberPricesEnabled();
  const definitions = await getParticipantFieldDefinitions();
  const createdByAdmin = cart.getData('created_by_admin') === true;

  // One line at a time: the same new child on two lines (two weeks) must
  // find the participant the first line created, not create a second one.
  const items = cart.getItems();
  const savedItems: any[] = [];
  for (const item of items) {
    const orderItem = await insert('order_item')
      .given({
        ...item.export(),
        uuid: uuidv4().replace(/-/g, ''),
        order_item_order_id: orderId
      })
      .execute(connection);

    const registrations = item.getData('registrations') || [];
    for (const reg of registrations) {
      const extraData = parseExtraData(reg.extraData);

      // Same customer + same name = same participant; other fields don't
      // decide identity, they only fill empty participant fields below.
      // The admin registers a participant it already knows (participantId);
      // in the storefront a logged-in customer may have picked one of their
      // own participants (#244), which is checked again here.
      let participantId: number | null = null;
      let ownParticipant = false;
      if (reg.participantId) {
        if (createdByAdmin) {
          participantId = Number(reg.participantId);
        } else if (await isOwnParticipant(connection, Number(reg.participantId), customer)) {
          participantId = Number(reg.participantId);
          ownParticipant = true;
        }
      }
      if (!participantId) {
        participantId = await findCustomerParticipant(
          connection,
          customer,
          reg.firstName,
          reg.lastName
        );
      }
      if (participantId) {
        await linkParticipantToCustomer(connection, participantId, customer);
      } else {
        const participant = await insert('participant')
          .given({
            first_name: reg.firstName,
            last_name: reg.lastName,
            customer_id: customer.customerId,
            customer_email: customer.email
          })
          .execute(connection);
        participantId = participant.insertId as number;
      }

      const participantData = { ...extraData };
      if (!copyMembershipNumber) {
        delete participantData[MEMBERSHIP_NUMBER_FIELD];
      }
      if (ownParticipant) {
        const asked = await fieldsToAsk(
          await loadFieldTarget(connection, {
            productId: item.getData('product_id'),
            variantId: item.getData('product_variant_id')
          })
        );
        const askedCodes = asked
          .map((field) => field.code)
          .filter((code) => copyMembershipNumber || code !== MEMBERSHIP_NUMBER_FIELD);
        await replaceParticipantFields(participantId, participantData, askedCodes, connection, definitions);
      } else {
        await fillEmptyParticipantFields(participantId, participantData, connection, definitions);
      }

      const registration = await insert('registration')
        .given({
          registration_participant_id: participantId,
          registration_product_id: item.getData('product_id'),
          product_variant_id: item.getData('product_variant_id')
        })
        .execute(connection);

      const registrationId = registration.insertId;
      // Answers of fields with their own participant column only fill the
      // participant: the order line doesn't keep a copy (#249).
      const lineAnswers = answersForOrderLine(extraData, definitions);

      await insert('order_item_registration')
        .given({
          order_item_id: orderItem.insertId,
          first_name: reg.firstName,
          last_name: reg.lastName,
          registration_id: registrationId,
          // The payer of this registration (fiscal attests); was never set.
          customer_id: customer.customerId,
          extra_data: Object.keys(lineAnswers).length > 0 ? JSON.stringify(lineAnswers) : null
        })
        .execute(connection);
    }

    savedItems.push(orderItem);
  }
  return savedItems;
}

// A committed, non-expiring seat hold per order line with a variant, so the
// cart's availability check (total_seats - reserved) accounts for this order.
// Cart-time holds with an expiry are a later follow-up.
export async function saveInventoryReservations(
  cart: Cart,
  orderId: number,
  connection: PoolClient
) {
  for (const item of cart.getItems()) {
    const variantId = item.getData('product_variant_id');
    if (!variantId) {
      continue;
    }
    const inventoryItem = await select('inventory_item_id')
      .from('inventory_item')
      .where('variant_id', '=', variantId)
      .load(connection, false);
    if (!inventoryItem) {
      continue;
    }
    await insert('inventory_reservation')
      .given({
        inventory_item_id: inventoryItem.inventory_item_id,
        order_id: orderId,
        seats_held: item.getData('qty'),
        expires_at: null
      })
      .execute(connection, false);
  }
}

async function saveOrderActivity(orderID: number, connection: PoolClient) {
  // Save order activities
  await insert('order_activity')
    .given({
      order_activity_order_id: orderID,
      comment: 'Order created',
      customer_notified: 0 // TODO: check config of SendGrid
    })
    .execute(connection);
}

// Every order has a customer (#222, ADR 0007): the logged-in customer, the
// customer with the cart's email, or a new one created silently.
async function resolveCartCustomer(cart: Cart, connection: PoolClient) {
  const billingAddressId = cart.getData('billing_address_id');
  const address = billingAddressId
    ? await select()
        .from('cart_address')
        .where('cart_address_id', '=', billingAddressId)
        .load(connection, false)
    : null;
  return resolveOrderCustomer(connection, {
    customerId: cart.getData('customer_id'),
    email: cart.getData('customer_email'),
    address
  });
}

function allItemsManagedByRegistration(cart: Cart): boolean {
  return cart.getItems().every(item => !!item.getData('manageRegistrations'));
}

export interface CreateOrderOptions {
  /**
   * A connection inside a transaction the caller owns (e.g. the admin, which
   * creates the customer, the cart and the order in one transaction, or a
   * test that rolls back). The order is then neither committed nor rolled
   * back here.
   */
  connection?: PoolClient;
}

async function createOrderFunc(cart: Cart, options: CreateOrderOptions = {}) {
  // Start creating order
  const ownsConnection = !options.connection;
  const connection = options.connection ?? (await getConnection(pool));
  try {
    if (ownsConnection) {
      await startTransaction(connection);
    }
    const skipShippingValidation = allItemsManagedByRegistration(cart);    
    // Validate the cart
    const validateResult = await validateBeforeCreateOrder(cart);
    if (!validateResult.valid) {
      throw new Error(
        `Order validation failed: ${validateResult.errors.join('\r\n-- ')}`
      );
    }
    // The customer the order belongs to, with the billing address saved to it
    const customer = await resolveCartCustomer(cart, connection);

    // Save order to DB
    const order = await hookable(saveOrder, { cart })(cart, connection, {
      skipShippingValidation,
      customer
    });

    // Save order items
    await hookable(saveOrderItems, { cart })(cart, order.insertId, connection, customer);

    // Reserve the seats of each variant for this order
    await hookable(saveInventoryReservations, { cart })(cart, order.insertId, connection);

    // Save order activity
    await hookable(saveOrderActivity, { cart })(order.insertId, connection);

    // Disable the cart
    await hookable(disableCart, { cart })(cart.getData('cart_id'), connection);

    if (ownsConnection) {
      await commit(connection);
    }
    return order;
  } catch (e) {
    if (ownsConnection) {
      await rollback(connection);
    }
    throw e;
  }
}

/**
 * Create a new order from the cart
 * @param cart
 * @returns {Promise<Object>} - The created order object
 * @throws {Error} - If the order creation fails due to validation errors or database issues
 */
export const createOrder = async (cart: Cart, options: CreateOrderOptions = {}) => {
  const order = await hookable(createOrderFunc, {
    cart
  })(cart, options);
  return order;
};
