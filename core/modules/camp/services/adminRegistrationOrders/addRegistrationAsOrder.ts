import { update } from '@evershop/postgres-query-builder';
import type { PoolClient } from '@evershop/postgres-query-builder';
import { getConfig } from '../../../../lib/util/getConfig.js';
import { hookable } from '../../../../lib/util/hookable.js';
import { Cart, createNewCart } from '../../../checkout/services/cart/Cart.js';
import {
  MANUAL_PAYMENT_METHOD,
  MANUAL_PAYMENT_METHOD_NAME,
  isOpenOrder
} from '../../../checkout/services/manualPayment.js';
import {
  createOrder,
  saveInventoryReservations,
  saveOrderItems
} from '../../../checkout/services/orderCreator.js';
import { captureOfflinePayment } from '../../../oms/services/captureOfflinePayment.js';
import { recalculateOrderTotals } from '../../../oms/services/recalculateOrderTotals.js';
import {
  cleanCheckoutAnswers,
  saveAdminOrderCheckoutFields
} from './checkoutFields.js';
import { CustomerChoice, OrderCustomer, resolveOrderCustomer } from './customer.js';
import { AdminRegistrationOrderError } from './errors.js';
import { collectAdminParticipantAnswers } from './participantFields.js';
import {
  addEvent,
  addOrderActivity,
  describeRegistration,
  inTransaction,
  isFull,
  loadOrderWithLines,
  loadVariant,
  OrderWithLines,
  VariantInfo
} from './shared.js';

export type PaymentState = 'unpaid' | 'paid_offline';

export type OrderTarget = { type: 'new' } | { type: 'open'; orderId: number };

export interface AddRegistrationInput {
  participantId: number;
  productId: number;
  /** Without one: the product's default variant */
  variantId?: number | null;
  /**
   * The unit price the organiser charges (0 = a free place). Empty: the
   * variant price, or the member price for a membership number.
   */
  price?: number | string | null;
  /** Participant field answers (see participantFields.ts) */
  participantFields?: Record<string, unknown> | null;
  /** Registration field answers, about this registration only */
  registrationFields?: Record<string, unknown> | null;
  /** Checkout field answers; only used when a new order is created */
  checkoutFields?: Record<string, unknown> | null;
  /** Default: the participant's own customer */
  customer?: CustomerChoice | null;
  /** A phone number for the customer when it has none yet */
  customerPhone?: string | null;
  /** Default: a new order */
  target?: OrderTarget | null;
  paymentState: PaymentState;
  /** Default: true */
  notifyCustomer?: boolean;
}

export interface AddRegistrationResult {
  order: OrderWithLines;
  /** The order line of this registration */
  orderItemId: number;
  registrationId: number;
  customer: OrderCustomer;
  /** Not errors: e.g. VARIANT_FULL when the organiser booked a full variant */
  warnings: string[];
}

export interface AdminServiceOptions {
  /** A connection in a transaction the caller owns (see inTransaction) */
  connection?: PoolClient;
}

function parsePrice(price: AddRegistrationInput['price']): number | null {
  if (price === undefined || price === null || price === '') {
    return null;
  }
  const amount = typeof price === 'number' ? price : parseFloat(String(price).replace(',', '.'));
  if (Number.isNaN(amount) || amount < 0) {
    throw new AdminRegistrationOrderError('INVALID_INPUT', 'The price must be 0 or more');
  }
  return amount;
}

async function loadParticipant(connection: PoolClient, participantId: number) {
  const { rows } = await connection.query(
    `SELECT * FROM participant WHERE participant_id = $1 FOR UPDATE`,
    [participantId]
  );
  if (!rows[0]) {
    throw new AdminRegistrationOrderError('NOT_FOUND', 'Participant not found');
  }
  return rows[0];
}

async function refuseDuplicate(
  connection: PoolClient,
  participantId: number,
  productId: number,
  variantId: number
): Promise<void> {
  const { rows } = await connection.query(
    `SELECT registration_id FROM registration
     WHERE registration_participant_id = $1 AND registration_product_id = $2
       AND product_variant_id = $3 AND status = 'active'
     LIMIT 1`,
    [participantId, productId, variantId]
  );
  if (rows[0]) {
    throw new AdminRegistrationOrderError(
      'DUPLICATE_REGISTRATION',
      'This participant is already registered for this variant'
    );
  }
}

/**
 * A cart row for the admin order, in the transaction, so the order (cart_id)
 * and plugins that keep checkout fields on the cart have one. It is never
 * active: nobody can check it out in the storefront.
 */
async function insertAdminCartRow(
  connection: PoolClient,
  customer: OrderCustomer,
  currency: string
): Promise<{ cart_id: number; uuid: string }> {
  const { rows } = await connection.query(
    `INSERT INTO cart (currency, customer_id, customer_group_id, customer_email, customer_full_name,
       status, sub_total, sub_total_incl_tax, sub_total_with_discount, sub_total_with_discount_incl_tax,
       total_qty, tax_amount, tax_amount_before_discount, shipping_tax_amount, grand_total,
       payment_method, payment_method_name)
     VALUES ($1, $2, $3, $4, $5, FALSE, 0, 0, 0, 0, 0, 0, 0, 0, 0, $6, $7)
     RETURNING cart_id, uuid`,
    [
      currency,
      customer.customerId,
      customer.groupId,
      customer.email,
      customer.fullName,
      MANUAL_PAYMENT_METHOD,
      MANUAL_PAYMENT_METHOD_NAME
    ]
  );
  return rows[0];
}

/**
 * Builds the admin cart with one registration line, priced by the same cart
 * rules as checkout (price, member price, tax), with the organiser's price
 * when given.
 */
async function buildAdminCart(
  connection: PoolClient,
  customer: OrderCustomer,
  participant: Record<string, any>,
  variant: VariantInfo,
  answers: Record<string, string>,
  price: number | null
): Promise<Cart> {
  // The same currency the cart's currency field resolves
  const row = await insertAdminCartRow(connection, customer, getConfig('shop.currency', 'USD'));
  const cart = await createNewCart({
    cart_id: row.cart_id,
    uuid: row.uuid,
    customer_id: customer.customerId,
    customer_group_id: customer.groupId,
    customer_email: customer.email,
    customer_full_name: customer.fullName,
    created_by_admin: true,
    payment_method: MANUAL_PAYMENT_METHOD,
    payment_method_name: MANUAL_PAYMENT_METHOD_NAME
  });

  const item = await cart.addItem(variant.product_id, 1, {
    first_name: participant.first_name,
    last_name: participant.last_name,
    extraData: Object.keys(answers).length > 0 ? answers : undefined,
    product_variant_id: variant.product_variant_id
  });
  // The participant is known: the order must not look it up by name.
  const registrations = (item.getData('registrations') || []).map((r: Record<string, unknown>) => ({
    ...r,
    participantId: participant.participant_id
  }));
  await item.setData('registrations', registrations);
  // A registration line is never shipped.
  await item.setData('manageRegistrations', true);
  if (price !== null) {
    await item.setData('price_override', price);
  }
  // Totals of the cart follow the line
  await cart.setData('items', cart.getItems(), true);

  if (cart.hasError()) {
    const errors = [
      ...Object.values(cart.getErrors()),
      ...cart.getItems().flatMap((i: any) => Object.values(i.getErrors()))
    ];
    throw new AdminRegistrationOrderError('INVALID_INPUT', String(errors[0] ?? 'The registration cannot be priced'));
  }

  const data = cart.exportData();
  await update('cart')
    .given({ ...data, status: false })
    .where('cart_id', '=', row.cart_id)
    .execute(connection, false);
  return cart;
}

async function loadOpenOrderForUpdate(
  connection: PoolClient,
  orderId: number,
  customerId: number
): Promise<Record<string, any>> {
  const { rows } = await connection.query(
    `SELECT * FROM "order" WHERE order_id = $1 FOR UPDATE`,
    [orderId]
  );
  const order = rows[0];
  if (!order) {
    throw new AdminRegistrationOrderError('NOT_FOUND', 'Order not found');
  }
  if (!isOpenOrder(order)) {
    throw new AdminRegistrationOrderError(
      'ORDER_NOT_OPEN',
      `Order #${order.order_number} is not an open order: only unpaid orders created in the admin can be extended`
    );
  }
  if (Number(order.customer_id) !== Number(customerId)) {
    throw new AdminRegistrationOrderError(
      'ORDER_OTHER_CUSTOMER',
      `Order #${order.order_number} belongs to another customer`
    );
  }
  return order;
}

async function addRegistrationAsOrderFunc(
  input: AddRegistrationInput,
  connection: PoolClient
): Promise<AddRegistrationResult> {
  const participantId = Number(input.participantId);
  const productId = Number(input.productId);
  if (!participantId || !productId) {
    throw new AdminRegistrationOrderError('INVALID_INPUT', 'A participant and a product are required');
  }
  if (input.paymentState !== 'unpaid' && input.paymentState !== 'paid_offline') {
    throw new AdminRegistrationOrderError('INVALID_INPUT', 'The payment state must be unpaid or paid offline');
  }
  const price = parsePrice(input.price);
  const notify = input.notifyCustomer !== false;
  const target: OrderTarget = input.target ?? { type: 'new' };

  const participant = await loadParticipant(connection, participantId);
  const variant = await loadVariant(
    connection,
    productId,
    input.variantId ? Number(input.variantId) : null
  );
  await refuseDuplicate(connection, participantId, productId, variant.product_variant_id);
  const warnings = isFull(variant) ? ['VARIANT_FULL'] : [];

  const customer = await resolveOrderCustomer(
    connection,
    participant,
    input.customer,
    input.customerPhone
  );
  const answers = await collectAdminParticipantAnswers(
    connection,
    { ...input.participantFields, ...input.registrationFields },
    variant,
    participant
  );

  // An open order to add to: checked before anything is written for it
  const openOrder =
    target.type === 'open'
      ? await loadOpenOrderForUpdate(connection, Number(target.orderId), customer.customerId)
      : null;

  const cart = await buildAdminCart(connection, customer, participant, variant, answers, price);
  const cartId = Number(cart.getData('cart_id'));
  await hookable(saveAdminOrderCheckoutFields, { cart })(
    cartId,
    openOrder ? {} : cleanCheckoutAnswers(input.checkoutFields),
    {
      customerId: customer.customerId,
      ...(openOrder ? { orderId: openOrder.order_id } : {}),
      newOrder: !openOrder
    },
    connection
  );

  let orderId: number;
  let orderItemId: number;
  if (openOrder) {
    orderId = openOrder.order_id;
    // The line priced by the cart is appended to the open order, with its
    // registration link and seat hold, as checkout would save it.
    // The order's customer (#222): a new participant belongs to it
    const saved = await hookable(saveOrderItems, { cart })(cart, orderId, connection, customer);
    orderItemId = saved[0].insertId;
    await hookable(saveInventoryReservations, { cart })(cart, orderId, connection);
    await recalculateOrderTotals(orderId, connection);
  } else {
    const created = await createOrder(cart, { connection });
    orderId = created.insertId ?? created.order_id;
    const { rows } = await connection.query(
      `SELECT order_item_id FROM order_item WHERE order_item_order_id = $1 ORDER BY order_item_id LIMIT 1`,
      [orderId]
    );
    orderItemId = rows[0].order_item_id;
  }

  const { rows: regRows } = await connection.query(
    `SELECT oir.registration_id, oi.product_name
     FROM order_item_registration oir JOIN order_item oi ON oi.order_item_id = oir.order_item_id
     WHERE oir.order_item_id = $1 LIMIT 1`,
    [orderItemId]
  );
  const registrationId = regRows[0]?.registration_id;
  await addOrderActivity(
    connection,
    orderId,
    `Registration added in the admin: ${describeRegistration(
      participant.first_name,
      participant.last_name,
      regRows[0]?.product_name,
      variant.variant_label
    )}${warnings.includes('VARIANT_FULL') ? ' - booked over capacity' : ''}`,
    notify
  );

  if (input.paymentState === 'paid_offline') {
    // Pays the whole order, also when adding to an open order (ADR-0010)
    await captureOfflinePayment(orderId, connection, 'Paid offline (recorded by the organiser).');
  }

  const order = await loadOrderWithLines(connection, orderId);
  if (openOrder) {
    await addEvent(connection, 'admin_order_registration_added', {
      order_id: orderId,
      order_item_id: orderItemId,
      registration_id: registrationId,
      notify_customer: notify
    });
  } else {
    const { rows } = await connection.query(`SELECT * FROM "order" WHERE order_id = $1`, [orderId]);
    await addEvent(connection, 'order_placed', {
      ...rows[0],
      created_by_admin: true,
      notify_customer: notify
    });
  }

  return { order, orderItemId, registrationId, customer, warnings };
}

/**
 * Adds a registration as an order (ADR-0010): a new order, or a line on an
 * open order of the same customer. Customer, cart, order, payment and events
 * are written in one transaction.
 */
export async function addRegistrationAsOrder(
  input: AddRegistrationInput,
  options: AdminServiceOptions = {}
): Promise<AddRegistrationResult> {
  return inTransaction(options.connection, (connection) =>
    hookable(addRegistrationAsOrderFunc, { input })(input, connection)
  );
}
