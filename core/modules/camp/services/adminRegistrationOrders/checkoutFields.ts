import type { PoolClient } from '@evershop/postgres-query-builder';
import { getValue } from '../../../../lib/util/registry.js';

// Checkout fields (GLOSSARY: asked once per order, about the customer, only
// added by plugins) in the admin wizard. When an organiser creates a new
// order they are asked, optional and filled in from the customer (ADR-0010).
//
// A plugin offers its fields through the `adminOrderCheckoutFields` value
// processor (context: { customerId, productId }) and saves the answers itself with an
// after-hook on `saveAdminOrderCheckoutFields`, in the order's transaction,
// typically on the admin cart row the order is created from, just as it
// saves them on the cart at checkout:
//
//   addProcessor('adminOrderCheckoutFields', async (fields, { customerId }) => [
//     ...fields, { code: 'payer_national_number', label: '...', type: 'text' }
//   ]);
//   hookAfter('saveAdminOrderCheckoutFields', async (_r, cartId, answers, context, connection) => { ... });

export interface AdminCheckoutField {
  code: string;
  label: string;
  type: 'text' | 'date' | 'select';
  placeholder?: string;
  /** Filled in from the customer */
  value?: string;
  /** A short note under the input, e.g. what is already on file (masked) */
  hint?: string;
}

export interface AdminCheckoutFieldsContext {
  customerId: number;
  /** The order the cart's line goes to, when appending to an open order */
  orderId?: number;
  /** True when a new order is created (the fields were asked) */
  newOrder: boolean;
}

export async function getAdminCheckoutFields(
  customerId: number | null,
  productId: number | null = null
): Promise<AdminCheckoutField[]> {
  const fields = await getValue<AdminCheckoutField[]>('adminOrderCheckoutFields', [], {
    customerId,
    productId
  });
  return Array.isArray(fields) ? fields : [];
}

/**
 * Core keeps no checkout field answers itself; plugins hook after this
 * function to save theirs. Called for every admin cart before its line is
 * saved, with empty answers when adding to an open order (not asked again).
 */
export async function saveAdminOrderCheckoutFields(
  _cartId: number,
  _answers: Record<string, string>,
  _context: AdminCheckoutFieldsContext,
  _connection: PoolClient
): Promise<void> {
  // Intentionally empty: see the plugin hook above.
}

/** Trimmed non-empty answers */
export function cleanCheckoutAnswers(values: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  if (!values || typeof values !== 'object') {
    return result;
  }
  for (const [code, value] of Object.entries(values as Record<string, unknown>)) {
    if (value === undefined || value === null) continue;
    const text = String(value).trim();
    if (text !== '') {
      result[code] = text;
    }
  }
  return result;
}
