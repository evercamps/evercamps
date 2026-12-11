import {
  commit,
  execute,
  getConnection,
  insert,
  PoolClient,
  rollback,
  select,
  startTransaction,
  update
} from '@evershop/postgres-query-builder';
import {
  debug,
  pool,
  resolveOrderStatus,
  cancelOrderRegistrations,
  createCustomer,
  createParticipant,
  createRegistration,
  getEnabledExtensions,
  findCustomerParticipant,
  resolveParticipantCustomer
} from '../core.js';
import {
  findMapByExternalId,
  findOrderMapByExternalId,
  finishBatch,
  recordOrderCreated,
  recordOrderFailed,
  recordOrderUpdated,
  startBatch
} from '../services/importBatch.js';
import { getWooCommerceSettings } from '../services/settings.js';
import type {
  ImportBatchSummary,
  OrderAddressImportData,
  OrderImportData,
  OrderItemImportData,
  WooCommerceOrder,
  WooCommerceOrderLineItem
} from '../types.js';
import { mapOrder } from './mapOrder.js';
import { createWooCommerceClient, fetchAllOrders } from './woocommerceClient.js';
import crypto from 'node:crypto';
import { ensureSeasonVariant, isUnseasonedTwin } from './importVariants.js';
import { campKey, parseCampProductName, seasonForDate } from './season.js';
import { findCampProduct } from './campProducts.js';
import { isValidNationalNumber, normaliseNationalNumber, sealNationalNumber } from '../belgianAdministration.js';
import { createCustomerNationalNumberImporter } from './customerNationalNumber.js';
import { findLineNameMap } from '../services/lineNameMap.js';

interface ImportedParticipant {
  firstName: string;
  lastName: string;
  birthDate: string | null;
  nationalNumber: string | null;
  // "Rijksregisternummer ouder" from the ticket: the payer's national number,
  // needed for the fiscal attest (core/.docs/fiscal-attests.md).
  payerNationalNumber: string | null;
}

// Local order_item id per WooCommerce line item id of one order.
type OrderItemIdsByLine = Map<number, number>;

async function resolveLocalProductId(
  externalProductId: number,
  productName?: string
): Promise<number> {  
  if (externalProductId) {
    const map = await findMapByExternalId(externalProductId);

    if (map?.product_id) {
      return map.product_id;
    }
  }

  // A line name mapped by hand on the "Unmapped order lines" admin page.
  const named = await findLineNameMap(productName);
  if (named) {
    return named.product_id;
  }

  // Legacy orders: WooCommerce gives product_id = 0,
  // so fall back to the product name.
  if (productName) {
    // Camp products are merged per camp type ("X 2022" -> "X"); a variation
    // line is named "<product> - <variation>".
    const { baseName } = parseCampProductName(productName.split(' - ')[0]);
    const camp = await findCampProduct(campKey(baseName));
    if (camp) {
      return camp.product_id;
    }


    const product = await select('product_description_product_id')
      .from('product_description')
      .where('name', '=', productName)
      .load(pool);

    if (product) {
      return product.product_description_product_id;
    }
  }

  debug(
    `Could not resolve WooCommerce product. ` +
    `External ID: ${externalProductId}, name: ${productName}`
  );

  return 0;
}

// A WC variation resolves through woocommerce_variation_map. A simple product
// (no variation id) resolves to the product's default variant, the same one
// native checkout uses. That way registrations/order lines of simple products
// carry a variant too, and match the registrations backfilled by camp
// migration Version-1.0.4 instead of creating duplicates on re-import.
async function resolveLocalVariantId(
  externalVariationId: number | null,
  productId: number | null,
  externalProductId?: number | null
): Promise<number | null> {
  if (!externalVariationId) {
    // A simple WC product's synthetic variant is mapped under the product's
    // own id (see mapVariant.variantInputFromSimpleProduct). For a merged
    // camp product this is that year's variant, not the default.
    if (externalProductId) {
      const simpleMap = await select('product_variant_id')
        .from('woocommerce_variation_map')
        .where('external_variation_id', '=', externalProductId)
        .load(pool);
      if (simpleMap?.product_variant_id) {
        return simpleMap.product_variant_id;
      }
    }
    if (!productId) {
      return null;
    }
    const defaultVariant = await select('product_variant_id')
      .from('product_variant')
      .where('product_id', '=', productId)
      .and('is_default', '=', true)
      .load(pool);
    return defaultVariant ? defaultVariant.product_variant_id : null;
  }

  const variationMap = await select('product_variant_id')
    .from('woocommerce_variation_map')
    .where('external_variation_id', '=', externalVariationId)
    .load(pool);

  if (!variationMap?.product_variant_id) {
    debug(
      `Could not resolve WooCommerce variation. ` +
      `External variation ID: ${externalVariationId}`
    );

    return null;
  }

  return variationMap.product_variant_id;
}

async function isMappedVariation(externalVariationId: number | null): Promise<boolean> {
  if (!externalVariationId) {
    return false;
  }
  const row = await select('product_variant_id')
    .from('woocommerce_variation_map')
    .where('external_variation_id', '=', externalVariationId)
    .load(pool);
  return !!row?.product_variant_id;
}

// Season of an order line: the year of its WooCommerce product ("X 2022" ->
// 2022, stored on woocommerce_product_map.external_year by the product
// import, or read from the line's product name), else the order date
// (1 October rule, see season.ts).
async function seasonForLine(item: OrderItemImportData, orderDate: string): Promise<number> {
  if (item.externalProductId) {
    const map = await findMapByExternalId(item.externalProductId);
    if (map?.external_year) {
      return map.external_year;
    }
  }
  const { year } = parseCampProductName((item.product_name || '').split(' - ')[0]);
  return year ?? seasonForDate(orderDate);
}

// The variant an order line is booked on: the WC variation's variant, for the
// line's season (kampweek "Week 1 zomer 2022"). See season.ts.
async function resolveOrderLineVariantId(
  item: OrderItemImportData,
  productId: number | null,
  orderDate: string
): Promise<number | null> {
  // A line whose WC variation isn't known here (deleted product/variation)
  // uses the variant chosen by hand for its name, as is (no season shift).
  if (!(await isMappedVariation(item.externalVariationId))) {
    const named = await findLineNameMap(item.product_name);
    if (named && named.product_id === productId) {
      return named.product_variant_id;
    }
  }
  const baseVariantId = await resolveLocalVariantId(
    item.externalVariationId,
    productId,
    item.externalProductId
  );
  if (!baseVariantId || !productId) {
    return baseVariantId;
  }
  return ensureSeasonVariant(productId, baseVariantId, await seasonForLine(item, orderDate));
}

async function findOrCreateCustomer(
  email: string | null,
  firstName: string | null,
  lastName: string | null
): Promise<number | null> {
  if (!email) {
    return null;
  }

  // Compared trimmed and case-insensitive, like createCustomer's duplicate
  // check (#222): "Jan@X.be" is the customer "jan@x.be", and the order is
  // linked to them instead of failing on "an account with this email exists".
  const findExisting = async (): Promise<number | null> => {
    const { rows } = await pool.query(
      `SELECT customer_id FROM customer WHERE lower(btrim(email)) = lower(btrim($1))
       ORDER BY customer_id LIMIT 1`,
      [email]
    );
    return rows[0]?.customer_id ?? null;
  };

  const existingCustomerId = await findExisting();
  if (existingCustomerId) {
    return existingCustomerId;
  }

  const fullName = [firstName, lastName]
    .filter((name) => name && name.trim())
    .join(' ')
    .trim();

  if (!fullName) {
    return null;
  }

  try {
    // skipEvents: no customer_registered event, so no welcome email per imported customer
    const customer = await createCustomer({
      email,
      password: crypto.randomUUID(),
      full_name: fullName
    }, { skipEvents: true });
    return customer.customer_id;
  } catch (e) {
    // Created in the meantime (or matched by createCustomer's own check):
    // link the order to that customer rather than losing the order.
    const createdMeanwhile = await findExisting();
    if (createdMeanwhile) {
      return createdMeanwhile;
    }
    throw e;
  }
}

async function insertAddress(
  address: OrderAddressImportData | null,
  connection: PoolClient
): Promise<number | null> {
  if (!address) {
    return null;
  }
  const result = await insert('order_address').given(address).execute(connection);
  return result.insertId;
}

// The reduce_product_stock_when_order_placed() trigger (see checkout module
// migrations) decrements product_inventory.qty on every order_item insert.
// Product import already synced current stock levels from WooCommerce (which
// already reflect these historical orders having been placed there), so
// letting the trigger fire again here would double-count the deduction -
// this immediately adds the same qty back for managed-stock products,
// mirroring the trigger's own WHERE clause so it stays a no-op for
// non-managed products.
async function compensateStockTrigger(
  productId: number | null,
  qty: number,
  connection: PoolClient
): Promise<void> {
  if(!productId) {
    return; 
  }
  await execute(
    connection,
    `UPDATE product_inventory SET qty = qty + ${qty} WHERE product_inventory_product_id = ${productId} AND manage_stock = TRUE`
  );
}

// "order" carries a NOT NULL cart_id with no FK to "cart" and nothing in the
// app reads it back, so imported orders point at this placeholder instead of
// creating a real (and otherwise unused) cart/cart_item row per order.
const PLACEHOLDER_CART_ID = 0;

// An order with only camp products (manage_registrations) has nothing to ship,
// like a native checkout order (orderCreator): shipment "not_required", so a
// paid one is Completed instead of staying Processing. A cancelled order
// keeps its cancelled shipment status.
async function markNoShipmentForCampOrder(
  mapped: OrderImportData,
  productIds: (number | null)[],
  connection: PoolClient
): Promise<void> {
  if (mapped.shipmentStatus === 'canceled' || productIds.length === 0) {
    return;
  }
  if (productIds.some((id) => id === null)) {
    return;
  }
  const { rows } = await connection.query(
    `SELECT count(*)::int AS camps FROM product
     WHERE product_id = ANY($1) AND manage_registrations = TRUE`,
    [[...new Set(productIds)]]
  );
  if (rows[0].camps === new Set(productIds).size) {
    mapped.shipmentStatus = 'not_required';
  }
}

async function createOrder(
  mapped: OrderImportData,
  resolvedItems: { item: OrderItemImportData; productId: number | null; productVariantId: number | null; }[],
  customerId: number | null,
  connection: PoolClient
): Promise<{
  orderId: number;
  billingAddressId: number | null;
  shippingAddressId: number | null;
  orderItemIds: OrderItemIdsByLine;
}> {
  const billingAddressId = await insertAddress(mapped.billingAddress, connection);
  const shippingAddressId = await insertAddress(mapped.shippingAddress, connection);

  const status = resolveOrderStatus(mapped.paymentStatus, mapped.shipmentStatus);

  const order = await insert('order')
    .given({
      order_number: mapped.order_number,
      status,
      cart_id: PLACEHOLDER_CART_ID,
      currency: mapped.currency,
      customer_id: customerId,
      customer_email: mapped.customer_email,
      customer_full_name: mapped.customer_full_name,
      shipping_fee_excl_tax: mapped.shipping_fee_excl_tax,
      shipping_fee_incl_tax: mapped.shipping_fee_incl_tax,
      discount_amount: mapped.discount_amount,
      sub_total: mapped.sub_total,
      sub_total_incl_tax: mapped.sub_total_incl_tax,
      sub_total_with_discount: mapped.sub_total_with_discount,
      sub_total_with_discount_incl_tax: mapped.sub_total_with_discount_incl_tax,
      total_qty: mapped.total_qty,
      tax_amount: mapped.tax_amount,
      tax_amount_before_discount: mapped.tax_amount_before_discount,
      shipping_tax_amount: mapped.shipping_tax_amount,
      total_tax_amount: mapped.total_tax_amount,
      grand_total: mapped.grand_total,
      payment_method: mapped.payment_method,
      payment_method_name: mapped.payment_method_name,
      shipping_address_id: shippingAddressId,
      billing_address_id: billingAddressId,
      payment_status: mapped.paymentStatus,
      shipment_status: mapped.shipmentStatus,
      created_at: mapped.createdAt,
      updated_at: mapped.createdAt
    })
    .execute(connection);

  const orderItemIds: OrderItemIdsByLine = new Map();
  for (const { item, productId, productVariantId } of resolvedItems) {
    const orderItem = await insert('order_item')
      .given({
        order_item_order_id: order.insertId,
        product_id: productId,
        product_variant_id: productVariantId,
        product_sku: item.product_sku,
        product_name: item.product_name,
        product_price: item.product_price,
        product_price_incl_tax: item.product_price_incl_tax,
        qty: item.qty,
        final_price: item.final_price,
        final_price_incl_tax: item.final_price_incl_tax,
        tax_percent: item.tax_percent,
        tax_amount: item.tax_amount,
        tax_amount_before_discount: item.tax_amount_before_discount,
        discount_amount: item.discount_amount,
        line_total: item.line_total,
        line_total_incl_tax: item.line_total_incl_tax,
        line_total_with_discount: item.line_total_with_discount,
        line_total_with_discount_incl_tax: item.line_total_with_discount_incl_tax
      })
      .execute(connection);
    orderItemIds.set(item.externalLineItemId, orderItem.insertId);

    await compensateStockTrigger(productId, item.qty, connection);
  }

  await insert('order_activity')
    .given({
      order_activity_order_id: order.insertId,
      comment: 'Order imported from WooCommerce.',
      customer_notified: false
    })
    .execute(connection);

  return {
    orderId: order.insertId,
    billingAddressId,
    shippingAddressId,
    orderItemIds
  };
}

export async function runOrderImport(): Promise<ImportBatchSummary> {
  const settings = await getWooCommerceSettings();
  if (!settings.storeUrl || !settings.consumerKey || !settings.consumerSecret) {
    throw new Error(
      'WooCommerce store URL, consumer key and consumer secret must be configured before importing.'
    );
  }

  const extensions = await getEnabledExtensions();

  // The national-number plugin is being renamed to "belgian-administration"
  // (core/.docs/plan-variant-import.md, step 23); accept both names.
  const nationalNumberEnabled = extensions.some((extension: any) =>
    ['national-number-field', 'belgian-administration'].includes(extension.name)
  );

  const client = createWooCommerceClient(settings);
  // Customer national number from the WC customer's custom field (meta_data).
  const importCustomerNationalNumber = createCustomerNationalNumberImporter(client, settings);
  const batchId = await startBatch('orders');

  let totalFetched = 0;
  let totalCreated = 0;
  let totalUpdated = 0;
  let totalFailed = 0;

  try {
    for await (const page of fetchAllOrders(client)) {
      for (const wcOrder of page as WooCommerceOrder[]) {
        totalFetched += 1;

        //debug(JSON.stringify(wcOrder, null, 2));

        const existing = await findOrderMapByExternalId(wcOrder.id);

        if (existing && existing.order_id) {
          const connection = await getConnection(pool);

          try {
            const mapped = mapOrder(wcOrder);

            const customerId = await findOrCreateCustomer(
              mapped.customer_email,
              mapped.customer_first_name,
              mapped.customer_last_name
            );
            await importCustomerNationalNumber(wcOrder, customerId);

            await startTransaction(connection);

            const orderItemIds = await mapExistingOrderItems(
              existing.order_id,
              mapped.items,
              wcOrder.date_created,
              connection
            );

            // Participants + registrations (+ their order_item_registration
            // link). Re-running the import on already-imported orders is also
            // the backfill for links that are missing.
            await importParticipantsForOrder(
              wcOrder,
              mapped,
              customerId,
              nationalNumberEnabled,
              orderItemIds,
              connection
            );
            await cancelRegistrationsOfCancelledOrder(mapped, existing.order_id, connection);

            const { rows: lines } = await connection.query(
              `SELECT product_id FROM order_item WHERE order_item_order_id = $1`,
              [existing.order_id]
            );
            await markNoShipmentForCampOrder(
              mapped,
              lines.map((line: { product_id: number | null }) => line.product_id),
              connection
            );

            const status = resolveOrderStatus(
              mapped.paymentStatus,
              mapped.shipmentStatus
            );

            await update('order')
              .given({
                status,
                payment_status: mapped.paymentStatus,
                shipment_status: mapped.shipmentStatus,
                customer_id: customerId,
                customer_email: mapped.customer_email,
                customer_full_name: mapped.customer_full_name,
                updated_at: new Date()
              })
              .where('order_id', '=', existing.order_id)
              .execute(connection);

            await commit(connection);

            await recordOrderUpdated(
              existing.woocommerce_order_map_id,
              batchId,
              wcOrder.date_modified
            );

            totalUpdated += 1;
          } catch (e) {
            await rollback(connection); 

            debug(
              'failed updating imported order ' +
              (e as Error).message
            );

            totalFailed += 1;

            await recordOrderFailed(
              batchId,
              wcOrder.id,
              (e as Error).message,
              existing.woocommerce_order_map_id
            );
          }
          continue;
        }

        const connection = await getConnection(pool);
        try {
          const mapped = mapOrder(wcOrder);

          const resolvedItems: { item: OrderItemImportData; productId: number; productVariantId: number | null; }[] = [];
          for (const item of mapped.items) {
            const productId = await resolveLocalProductId(item.externalProductId, item.product_name);
            const productVariantId = await resolveOrderLineVariantId(
              item,
              productId,
              wcOrder.date_created
            );
            resolvedItems.push({ item, productId, productVariantId });
          }

          const customerId = await findOrCreateCustomer(mapped.customer_email,
            mapped.customer_first_name, mapped.customer_last_name);
          await importCustomerNationalNumber(wcOrder, customerId);

          await startTransaction(connection);

          await markNoShipmentForCampOrder(
            mapped,
            resolvedItems.map((r) => r.productId),
            connection
          );

          // Order (and its order_items) first, so each registration can be
          // linked to the order line it was paid on.
          const created = await createOrder(mapped, resolvedItems, customerId, connection);

          await importParticipantsForOrder(
            wcOrder,
            mapped,
            customerId,
            nationalNumberEnabled,
            created.orderItemIds,
            connection
          );
          await cancelRegistrationsOfCancelledOrder(mapped, created.orderId, connection);
          await commit(connection);

          await recordOrderCreated(
            batchId,
            wcOrder.id,
            created.orderId,
            created.billingAddressId,
            created.shippingAddressId,
            wcOrder.date_modified,
            existing ? existing.woocommerce_order_map_id : undefined
          );
          totalCreated += 1;
        } catch (e) {
          await rollback(connection);
          debug('failed importing order ' + (e as Error).message + ' ' + JSON.stringify(wcOrder.id));
          totalFailed += 1;
          await recordOrderFailed(
            batchId,
            wcOrder.id,
            (e as Error).message,
            existing ? existing.woocommerce_order_map_id : undefined
          );
        }
      }
    }

    const status =
      totalFailed === 0 ? 'completed' : totalCreated + totalUpdated > 0 ? 'partial' : 'failed';
    return await finishBatch(batchId, status, {
      totalFetched,
      totalCreated,
      totalUpdated,
      totalFailed
    });
  } catch (e) {
    await finishBatch(batchId, 'failed', {
      totalFetched,
      totalCreated,
      totalUpdated,
      totalFailed,
      errorMessage: (e as Error).message
    });
    throw e;
  }
}

function extractParticipants(
  lineItem: WooCommerceOrderLineItem
): ImportedParticipant[] {
  return lineItem.meta_data
    .filter((meta) => meta.display_key?.startsWith('Ticket #'))
    .map((meta) => {
      const value = meta.display_value;

      const firstNameMatch = value.match(
        /Voornaam:\s*(.*?)\s+Naam:/
      );

      const lastNameMatch = value.match(
        /Naam:\s*(.*?)\s+Geboortedatum:/
      );

      const birthDateMatch = value.match(
        /Geboortedatum:\s*(.*?)(?=\s+Rijksregisternummer kind)/
      );

      const nationalNumberMatch = value.match(
        /Rijksregisternummer kind \(fiscaal attest\):\s*(.*?)(?=\s+Rijksregisternummer ouder)/
      );

      if (!firstNameMatch || !lastNameMatch) {
        // Not the ticket text: it holds national numbers, and this message
        // is logged and stored on the order map (ADR-0012, #252)
        const missing = [!firstNameMatch && 'first name', !lastNameMatch && 'last name']
          .filter(Boolean)
          .join(' and ');
        throw new Error(
          `Could not parse participant (${missing} missing) on ${meta.display_key} ` +
            `of WooCommerce line item ${lineItem.id}.`
        );
      }

      // The parent's (payer's) national number, ticket field
      // "Rijksregisternummer ouder (fiscaal attest)" (hard-coded: this import
      // is specific to this WooCommerce shop). Take the digits, dots, dashes
      // and slashes after the colon; "/" means not filled in. Only a valid
      // Belgian national number is kept.
      const payerNationalNumberMatch =
        value.match(/Rijksregisternummer ouder \(fiscaal attest\):\s*([0-9.\-/ ]+)/) ??
        value.match(/Rijksregisternummer ouder[^:]*:\s*([0-9.\-/ ]+)/);

      const rawBirthDate = birthDateMatch?.[1]?.trim();
      const rawNationalNumber = nationalNumberMatch?.[1]?.trim();
      const payerDigits = normaliseNationalNumber(payerNationalNumberMatch?.[1]);
      const payerNationalNumber = isValidNationalNumber(payerDigits) ? payerDigits : null;
      if (payerDigits && !payerNationalNumber) {
        // Never log the number itself (belgian-administration ADR-0012)
        debug('Ignoring an invalid parent national number on a ticket.');
      }

      const birthDate =
        rawBirthDate && rawBirthDate !== '/'
          ? normalizeBirthDate(rawBirthDate)
          : null;

      const nationalNumber =
        rawNationalNumber && rawNationalNumber !== '/'
          ? normaliseNationalNumber(rawNationalNumber)
          : null;

      return {
        firstName: firstNameMatch[1].trim(),
        lastName: lastNameMatch[1].trim(),
        birthDate,
        nationalNumber,
        payerNationalNumber
      };
    });
}

/**
 * The customer's participant with this name, or a new one (#216). A
 * participant belongs to one customer (the order's email); within that
 * customer the name alone decides identity. Birth date and national number
 * only fill fields that are still empty.
 */
async function findOrCreateParticipant(
  participant: ImportedParticipant,
  customerId: number | null,
  customerEmail: string | null,
  nationalNumberEnabled: boolean
): Promise<number> {
  const customer = await resolveParticipantCustomer(pool, {
    customerId,
    email: customerEmail
  });

  const existingId = await findCustomerParticipant(
    pool,
    customer,
    participant.firstName,
    participant.lastName
  );
  if (existingId) {
    await fillEmptyImportedFields(existingId, participant, nationalNumberEnabled);
    return existingId;
  }

  const data: any = {
    first_name: participant.firstName,
    last_name: participant.lastName,
    customer_id: customer.customerId,
    customer_email: customer.email
  };

  if (participant.birthDate) {
    data.birth_date = participant.birthDate;
  }

  // Only add national-number fields when the extension is enabled. An
  // invalid number is left out (the participant is created without it).
  if (nationalNumberEnabled) {
    if (participant.nationalNumber && isValidNationalNumber(participant.nationalNumber)) {
      data.national_number = sealNationalNumber(participant.nationalNumber);
    } else if (participant.nationalNumber) {
      // Never log the number itself (belgian-administration ADR-0012)
      debug(
        `Invalid national number for participant ${participant.firstName} ${participant.lastName}: ` +
          'creating it without one.'
      );
    }
  }

  const created = await createParticipant(data);
  return created.insertId;
}

// Birth date and national number from the import, only where the existing
// participant has none yet. They never decide which participant it is.
async function fillEmptyImportedFields(
  participantId: number,
  participant: ImportedParticipant,
  nationalNumberEnabled: boolean
): Promise<void> {
  if (participant.birthDate) {
    await update('participant')
      .given({ birth_date: participant.birthDate })
      .where('participant_id', '=', participantId)
      .and('birth_date', 'IS NULL', null)
      .execute(pool);
  }
  if (
    nationalNumberEnabled &&
    participant.nationalNumber &&
    isValidNationalNumber(participant.nationalNumber)
  ) {
    await pool.query(
      `UPDATE participant SET national_number = $2
       WHERE participant_id = $1 AND (national_number IS NULL OR national_number = '')`,
      [participantId, sealNationalNumber(participant.nationalNumber)]
    );
  }
}

/**
 * A WooCommerce order that is cancelled, refunded or failed (payment status
 * 'canceled', see mapOrder.ts) holds no places: its registrations are
 * cancelled the way core cancels an order's registrations (only those linked
 * to its lines; nothing is deleted, GLOSSARY "Cancelled registration").
 */
async function cancelRegistrationsOfCancelledOrder(
  mapped: OrderImportData,
  orderId: number,
  connection: PoolClient
): Promise<void> {
  if (mapped.paymentStatus === 'canceled') {
    await cancelOrderRegistrations(orderId, connection);
  }
}

async function createOrUpdateRegistration(
  participantId: number,
  productId: number,
  productVariantId: number | null,
  // the order lines of the order being imported
  orderItemIds: number[],
  // the WooCommerce order is cancelled, refunded or failed
  orderCancelled: boolean,
  connection: PoolClient
): Promise<number> {
  // A registration comes from one order (GLOSSARY "Registration"). Only reuse
  // one that is already linked to this order (an earlier run), or one linked
  // to no order at all that still holds its place. A registration of another
  // order is never reused: cancelling that order would cancel this one too.
  const { rows: registrations } = await connection.query(
    `SELECT r.*, oi.order_item_id AS linked_order_item_id
     FROM registration r
     LEFT JOIN order_item_registration oir ON oir.registration_id = r.registration_id
     LEFT JOIN order_item oi ON oi.order_item_id = oir.order_item_id
     WHERE r.registration_participant_id = $1 AND r.registration_product_id = $2
       AND (
         oi.order_item_id = ANY($3::int[])
         OR (oir.order_item_registration_id IS NULL AND r.status <> 'canceled')
       )
     ORDER BY (oi.order_item_id IS NULL), r.registration_id`,
    [participantId, productId, orderItemIds]
  );

  // The exact participant/product/variant registration already exists.
  const exactRegistration = registrations.find(
    (registration: any) =>
      (registration.product_variant_id ?? null) === productVariantId
  );

  if (exactRegistration) {
    return exactRegistration.registration_id;
  }

  // A WooCommerce variant exists, but the old registration does not have
  // its (season) variant assigned yet: it has no variant at all, or it is on
  // the pre-season version of the same week (imported before seasons
  // existed). Move it to this order's season variant.
  if (productVariantId !== null) {
    const registrationsWithoutVariant: any[] = [];
    for (const registration of registrations) {
      if (
        registration.product_variant_id == null ||
        (await isUnseasonedTwin(registration.product_variant_id, productVariantId))
      ) {
        registrationsWithoutVariant.push(registration);
      }
    }

    if (registrationsWithoutVariant.length === 1) {
      await update('registration')
        .given({
          product_variant_id: productVariantId
        })
        .where(
          'registration_id',
          '=',
          registrationsWithoutVariant[0].registration_id
        )
        .execute(connection);

      return registrationsWithoutVariant[0].registration_id;
    }

    if (registrationsWithoutVariant.length > 1) {
      throw new Error(
        `Cannot safely assign variant ${productVariantId} to participant ` +
        `${participantId} and product ${productId}: multiple registrations ` +
        `without a variant were found.`
      );
    }
  }

  if (orderCancelled) {
    // A cancelled order's registration holds no place (GLOSSARY: Cancelled
    // registration), so it is created cancelled right away. Core's
    // createRegistration would refuse it when the child has an active
    // registration for the same week from another order (e.g. the order
    // that replaced this one), and that is not a conflict.
    const { rows } = await connection.query(
      `INSERT INTO registration
         (registration_participant_id, registration_product_id, product_variant_id, status, canceled_at)
       VALUES ($1, $2, $3, 'canceled', NOW())
       RETURNING registration_id`,
      [participantId, productId, productVariantId]
    );
    return rows[0].registration_id;
  }

  // The child already holds this place through another (active) order: a
  // double booking in WooCommerce. Say which order, instead of core's bare
  // "Registration already exists".
  const { rows: taken } = await connection.query(
    `SELECT o.order_number
     FROM registration r
     JOIN order_item_registration oir ON oir.registration_id = r.registration_id
     JOIN order_item oi ON oi.order_item_id = oir.order_item_id
     JOIN "order" o ON o.order_id = oi.order_item_order_id
     WHERE r.registration_participant_id = $1 AND r.registration_product_id = $2
       AND r.product_variant_id IS NOT DISTINCT FROM $3 AND r.status = 'active'
     LIMIT 1`,
    [participantId, productId, productVariantId]
  );
  if (taken[0]) {
    throw new Error(
      `Participant ${participantId} is already registered for this product and variant ` +
      `through order #${taken[0].order_number} (double booking in WooCommerce?)`
    );
  }

  const created = await createRegistration({
    registration_participant_id: participantId,
    registration_product_id: productId,
    product_variant_id: productVariantId
  }, { routeId: 'importOrders' });
  return created.insertId;
}

// Links a registration to the order line it was paid on: the same
// order_item_registration row native checkout writes in
// orderCreator.saveOrderItems. Without it the registration has no amount
// (needed for the fiscal attests). Idempotent: an already-linked registration
// is left as it is. National numbers are never copied onto the order line
// (#249): the child's is on the participant, the parent's on the customer.
async function linkRegistrationToOrderItem(
  orderItemId: number,
  registrationId: number,
  participant: ImportedParticipant,
  customerId: number | null,
  connection: PoolClient
): Promise<void> {
  const existing = await select('order_item_registration_id')
    .from('order_item_registration')
    .where('registration_id', '=', registrationId)
    .load(connection, false);
  if (existing) {
    // Already linked (earlier run): fill in the parent's national number when missing.
    await savePayerOnCustomer(connection, customerId, participant.payerNationalNumber);
    return;
  }

  const extraData: Record<string, string> = {};
  if (participant.birthDate) {
    extraData.birth_date = participant.birthDate;
  }

  await insert('order_item_registration')
    .given({
      order_item_id: orderItemId,
      registration_id: registrationId,
      first_name: participant.firstName,
      last_name: participant.lastName,
      customer_id: customerId,
      extra_data: Object.keys(extraData).length > 0 ? JSON.stringify(extraData) : null
    })
    .execute(connection, false);
  await savePayerOnCustomer(connection, customerId, participant.payerNationalNumber);
}

const columnCache = new Map<string, boolean>();
async function columnExists(connection: PoolClient, table: string, column: string): Promise<boolean> {
  const key = `${table}.${column}`;
  if (!columnCache.has(key)) {
    const result = await connection.query(
      `SELECT 1 FROM information_schema.columns WHERE table_name = $1 AND column_name = $2`,
      [table, column]
    );
    columnCache.set(key, result.rows.length > 0);
  }
  return columnCache.get(key)!;
}

// The order customer is the parent who filled in the ticket: their national
// number (customer.national_number, belgian-administration plugin) is filled
// when still empty - a number entered in EverCamps is never overwritten.
async function savePayerOnCustomer(
  connection: PoolClient,
  customerId: number | null,
  payerNationalNumber: string | null
): Promise<void> {
  if (!customerId || !payerNationalNumber) {
    return;
  }
  if (!(await columnExists(connection, 'customer', 'national_number'))) {
    return;
  }
  await connection.query(
    `UPDATE customer SET national_number = $1
     WHERE customer_id = $2 AND (national_number IS NULL OR national_number = '')`,
    [sealNationalNumber(payerNationalNumber), customerId]
  );
}

// For an order imported earlier: find the local order_item of each WC line
// item (order_item doesn't store the WC line id). Matched on product, then on
// the order's season variant. An order_item without a variant (imported
// before variants were wired) or on the pre-season version of the same week
// also matches, and is moved to the season variant. Each order_item is used
// once, so two lines of the same product map to two order_items.
async function mapExistingOrderItems(
  orderId: number,
  items: OrderItemImportData[],
  orderDate: string,
  connection: PoolClient
): Promise<OrderItemIdsByLine> {
  const orderItems = await select('order_item_id', 'product_id', 'product_variant_id')
    .from('order_item')
    .where('order_item_order_id', '=', orderId)
    .execute(connection, false);

  const used = new Set<number>();
  const result: OrderItemIdsByLine = new Map();

  for (const item of items) {
    const productId = await resolveLocalProductId(item.externalProductId, item.product_name);
    if (!productId) {
      continue;
    }
    const variantId = await resolveOrderLineVariantId(item, productId, orderDate);
    const candidates = orderItems.filter(
      (row: any) => !used.has(row.order_item_id) && row.product_id === productId
    );
    let match =
      candidates.find((row: any) => row.product_variant_id === variantId) ||
      candidates.find((row: any) => row.product_variant_id == null);
    if (!match && variantId !== null) {
      for (const row of candidates) {
        if (await isUnseasonedTwin(row.product_variant_id, variantId)) {
          match = row;
          break;
        }
      }
    }
    if (!match) {
      debug(
        `No local order_item found for WooCommerce line item ${item.externalLineItemId} ` +
        `of order ${orderId}; its registrations are not linked.`
      );
      continue;
    }
    used.add(match.order_item_id);
    result.set(item.externalLineItemId, match.order_item_id);

    if (variantId !== null && match.product_variant_id !== variantId) {
      await update('order_item')
        .given({ product_variant_id: variantId })
        .where('order_item_id', '=', match.order_item_id)
        .execute(connection, false);
    }
  }
  return result;
}

async function importParticipantsForOrder(
  wcOrder: WooCommerceOrder,
  mapped: OrderImportData,
  customerId: number | null,
  nationalNumberEnabled : boolean,
  orderItemIds: OrderItemIdsByLine,
  connection: PoolClient
): Promise<void> {
  for (const item of mapped.items) {
    const productId = await resolveLocalProductId(
      item.externalProductId, item.product_name
    );
    // The line's season (year of its WC product) decides the kampweek variant.
    const productVariantId = await resolveOrderLineVariantId(
      item,
      productId,
      wcOrder.date_created
    );

    if (!productId) {
      debug(
        `Skipping participants for line item ${item.externalLineItemId}: ` +
        `no local product found for WooCommerce product ${item.externalProductId}`
      );

      continue;
    }

    if (item.externalVariationId && !productVariantId) {
      throw new Error(
        `No local variant mapping found for WooCommerce variation ` +
        `${item.externalVariationId}.`
      );
    }

    const wcLineItem = wcOrder.line_items.find(
      (lineItem) => lineItem.id === item.externalLineItemId
    );

    if (!wcLineItem) {
      throw new Error(
        `WooCommerce line item ${item.externalLineItemId} could not be found.`
      );
    }

    const participants = extractParticipants(wcLineItem);

    for (const participant of participants) {
      const participantId = await findOrCreateParticipant(
        participant,
        customerId,
        mapped.customer_email,
        nationalNumberEnabled
      );

      const registrationId = await createOrUpdateRegistration(
        participantId,
        productId,
        productVariantId,
        [...orderItemIds.values()],
        mapped.paymentStatus === 'canceled',
        connection
      );

      const orderItemId = orderItemIds.get(item.externalLineItemId);
      if (orderItemId) {
        await linkRegistrationToOrderItem(
          orderItemId,
          registrationId,
          participant,
          customerId,
          connection
        );
      }
    }
  }
}

function normalizeBirthDate(value: string): string | null {
  const match = value.match(
    /^(\d{2})[\/\-\s](\d{2})[\/\-\s](\d{4})$/
  );

  if (!match) {
    return null;
  }

  const [, day, month, year] = match;

  const dayNumber = Number(day);
  const monthNumber = Number(month);
  const yearNumber = Number(year);

  const date = new Date(
    yearNumber,
    monthNumber - 1,
    dayNumber
  );

  if (
    date.getFullYear() !== yearNumber ||
    date.getMonth() !== monthNumber - 1 ||
    date.getDate() !== dayNumber
  ) {
    debug(`Invalid birth date from WooCommerce: ${value}`);
    return null;
  }

  return `${year}-${month}-${day}`;
}