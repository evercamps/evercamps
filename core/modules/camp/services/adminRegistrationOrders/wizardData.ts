import type { PoolClient } from '@evershop/postgres-query-builder';
import { MANUAL_PAYMENT_METHOD } from '../../../checkout/services/manualPayment.js';
import { variantLabelSql } from '../../../catalog/services/product/variantLabel.js';
import { memberPricesEnabled } from '../memberPricesSetting.js';
import { AdminCheckoutField, getAdminCheckoutFields } from './checkoutFields.js';
import { findCustomerByEmail, participantCustomerOf } from './customer.js';
import { AdminRegistrationOrderError } from './errors.js';
import { AdminParticipantField, getAdminParticipantFields, getAdminRegistrationFields } from './participantFields.js';
import { describeRegistration, freeSeats, inTransaction, loadVariant } from './shared.js';
import type { AdminServiceOptions } from './addRegistrationAsOrder.js';

export interface OpenOrderSummary {
  orderId: number;
  uuid: string;
  orderNumber: string;
  grandTotal: number;
  currency: string;
  createdAt: string;
  registrations: string[];
}

/**
 * The open orders of a customer (unpaid orders created in the admin), the
 * only orders a registration can be added to. Pending storefront orders are
 * never among them (ADR-0010).
 */
export async function findOpenOrders(
  customerId: number,
  options: AdminServiceOptions = {}
): Promise<OpenOrderSummary[]> {
  return inTransaction(options.connection, async (connection) => {
    const { rows } = await connection.query(
      `SELECT o.order_id, o.uuid, o.order_number, o.grand_total, o.currency, o.created_at
       FROM "order" o
       WHERE o.customer_id = $1 AND o.payment_method = $2 AND o.payment_status = 'pending'
         AND o.status NOT IN ('canceled', 'closed')
       ORDER BY o.order_id DESC`,
      [customerId, MANUAL_PAYMENT_METHOD]
    );
    const result: OpenOrderSummary[] = [];
    for (const o of rows) {
      const { rows: regs } = await connection.query(
        `SELECT oir.first_name, oir.last_name, oi.product_name,
                ${variantLabelSql('oi.product_variant_id')} AS variant_label
         FROM order_item oi
         JOIN order_item_registration oir ON oir.order_item_id = oi.order_item_id
         JOIN registration r ON r.registration_id = oir.registration_id
         WHERE oi.order_item_order_id = $1 AND r.status <> 'canceled'
         ORDER BY oi.order_item_id`,
        [o.order_id]
      );
      result.push({
        orderId: o.order_id,
        uuid: o.uuid,
        orderNumber: String(o.order_number),
        grandTotal: Number(o.grand_total),
        currency: o.currency,
        createdAt: o.created_at instanceof Date ? o.created_at.toISOString() : String(o.created_at),
        registrations: regs.map((r: any) =>
          describeRegistration(r.first_name, r.last_name, r.product_name, r.variant_label)
        )
      });
    }
    return result;
  });
}

export interface WizardCustomer {
  customerId: number;
  fullName: string | null;
  email: string;
  phone: string | null;
}

export interface RegistrationOrderDraft {
  participant: {
    participantId: number;
    firstName: string;
    lastName: string;
    /** The participant's own customer, shown read-only; null = pick or create one */
    customer: WizardCustomer | null;
  };
  variant: {
    productVariantId: number;
    productId: number;
    /** The variant's name (its options); null when it has none */
    label: string | null;
    sku: string;
    price: number;
    /** Only while member prices are switched on */
    memberPrice: number | null;
    /** Null when the variant's seats aren't counted */
    freeSeats: number | null;
    full: boolean;
  } | null;
  participantFields: AdminParticipantField[];
  /** Asked after the participant fields, always empty */
  registrationFields: AdminParticipantField[];
  /** For the customer given (or the participant's own); asked for a new order */
  checkoutFields: AdminCheckoutField[];
  /** The customer that already has the email asked about, if any */
  emailCustomer: WizardCustomer | null;
}

async function wizardCustomer(connection: PoolClient, customerId: number): Promise<WizardCustomer | null> {
  const { rows } = await connection.query(
    `SELECT c.customer_id, c.full_name, c.email,
       (SELECT a.telephone FROM customer_address a
        WHERE a.customer_id = c.customer_id AND a.telephone IS NOT NULL AND btrim(a.telephone) <> ''
        ORDER BY a.is_default DESC NULLS LAST, a.customer_address_id LIMIT 1) AS phone
     FROM customer c WHERE c.customer_id = $1`,
    [customerId]
  );
  const c = rows[0];
  return c ? { customerId: c.customer_id, fullName: c.full_name, email: c.email, phone: c.phone ?? null } : null;
}

/**
 * Everything the "Add registration" wizard shows for a participant, and
 * optionally a product/variant, a chosen customer and an email to check.
 */
export async function getRegistrationOrderDraft(
  query: {
    participantId: number;
    productId?: number | null;
    variantId?: number | null;
    customerId?: number | null;
    email?: string | null;
  },
  options: AdminServiceOptions = {}
): Promise<RegistrationOrderDraft> {
  return inTransaction(options.connection, async (connection) => {
    const { rows } = await connection.query(`SELECT * FROM participant WHERE participant_id = $1`, [
      query.participantId
    ]);
    const participant = rows[0];
    if (!participant) {
      throw new AdminRegistrationOrderError('NOT_FOUND', 'Participant not found');
    }
    const own = await participantCustomerOf(connection, participant);
    const ownCustomer = own ? await wizardCustomer(connection, own.customer_id) : null;

    let variant: RegistrationOrderDraft['variant'] = null;
    let variantRow = null;
    if (query.productId) {
      variantRow = await loadVariant(connection, Number(query.productId), query.variantId ? Number(query.variantId) : null);
      const free = freeSeats(variantRow);
      const membersOn = await memberPricesEnabled();
      variant = {
        productVariantId: variantRow.product_variant_id,
        productId: variantRow.product_id,
        label: variantRow.variant_label,
        sku: variantRow.sku,
        price: Number(variantRow.price),
        memberPrice:
          membersOn && variantRow.member_price !== null && variantRow.member_price !== undefined
            ? Number(variantRow.member_price)
            : null,
        freeSeats: free,
        full: free !== null && free < 1
      };
    }

    const customerId = ownCustomer?.customerId ?? (query.customerId ? Number(query.customerId) : null);
    const emailRow = query.email ? await findCustomerByEmail(connection, query.email) : null;

    return {
      participant: {
        participantId: participant.participant_id,
        firstName: participant.first_name,
        lastName: participant.last_name,
        customer: ownCustomer
      },
      variant,
      participantFields: await getAdminParticipantFields(connection, participant, variantRow),
      registrationFields: await getAdminRegistrationFields(connection),
      checkoutFields: await getAdminCheckoutFields(customerId, variantRow?.product_id ?? null),
      emailCustomer: emailRow ? await wizardCustomer(connection, emailRow.customer_id) : null
    };
  });
}
