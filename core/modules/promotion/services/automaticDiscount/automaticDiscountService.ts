import { del, insert, select, update } from '@evershop/postgres-query-builder';
import { pool } from '../../../../lib/postgres/connection.js';
import { hookable } from '../../../../lib/util/hookable.js';
import type { AutomaticDiscountRule } from './calculateAutomaticDiscounts.js';
import {
  AutomaticDiscountCondition,
  AutomaticDiscountError,
  normalizeConditions
} from './conditions.js';

// Creating, changing and deleting automatic discounts (ADR-0016). Placed
// orders keep their own copy, so any of these is safe at any time.

export { AutomaticDiscountError };

export interface AutomaticDiscountInput {
  name?: unknown;
  amount?: unknown;
  status?: unknown;
  combines?: unknown;
  conditions?: unknown;
}

interface AutomaticDiscountRow {
  automatic_discount_id: number;
  uuid: string;
  name: string;
  amount: string | number;
  status: boolean;
  combines: boolean;
  conditions: AutomaticDiscountCondition[] | string | null;
}

function parseConditions(raw: AutomaticDiscountRow['conditions']): AutomaticDiscountCondition[] {
  if (!raw) return [];
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch {
      return [];
    }
  }
  return raw;
}

export function toAutomaticDiscountRule(row: AutomaticDiscountRow): AutomaticDiscountRule {
  return {
    uuid: row.uuid,
    name: row.name,
    amount: Number(row.amount) || 0,
    combines: row.combines !== false,
    conditions: parseConditions(row.conditions)
  };
}

const toBoolean = (value: unknown): boolean =>
  value === true || value === 1 || value === '1' || value === 'true';

function name(value: unknown): string {
  const text = String(value ?? '').trim();
  if (!text) {
    throw new AutomaticDiscountError('Name is required');
  }
  return text;
}

/** A positive amount in euro; a decimal comma is fine. */
function amount(value: unknown): number {
  const text = String(value ?? '').trim().replace(',', '.');
  const number = Number(text);
  if (!text || !Number.isFinite(number) || number <= 0) {
    throw new AutomaticDiscountError('Amount must be more than 0');
  }
  return Math.round(number * 100) / 100;
}

/** The attribute a "same variant attribute" condition groups by must exist and be a variant attribute (ADR-0004). */
async function checkAttributes(conditions: AutomaticDiscountCondition[]) {
  for (const condition of conditions) {
    if (condition.type !== 'same_variant_attribute') continue;
    const attribute = await select('attribute_id', 'role')
      .from('attribute')
      .where('attribute_id', '=', condition.attributeId)
      .load(pool);
    if (!attribute) {
      throw new AutomaticDiscountError('The chosen attribute does not exist');
    }
    if (attribute.role !== 'variant') {
      throw new AutomaticDiscountError('The chosen attribute is not a variant attribute');
    }
  }
}

async function toRow(data: AutomaticDiscountInput) {
  const conditions = normalizeConditions(data.conditions);
  await checkAttributes(conditions);
  return {
    name: name(data.name),
    amount: amount(data.amount),
    status: data.status === undefined ? true : toBoolean(data.status),
    combines: data.combines === undefined ? true : toBoolean(data.combines),
    conditions: JSON.stringify(conditions)
  };
}

async function loadByUuid(uuid: string): Promise<AutomaticDiscountRow> {
  const row = await select().from('automatic_discount').where('uuid', '=', uuid).load(pool);
  if (!row) {
    throw new AutomaticDiscountError('Automatic discount not found');
  }
  return row;
}

async function createAutomaticDiscount(data: AutomaticDiscountInput, context: Record<string, unknown> = {}) {
  const row = await toRow(data);
  const result = await insert('automatic_discount').given(row).execute(pool);
  return select().from('automatic_discount').where('automatic_discount_id', '=', result.insertId).load(pool);
}

async function updateAutomaticDiscount(uuid: string, data: AutomaticDiscountInput, context: Record<string, unknown> = {}) {
  const current = await loadByUuid(uuid);
  const row = await toRow(data);
  await update('automatic_discount')
    .given({ ...row, updated_at: new Date() })
    .where('automatic_discount_id', '=', current.automatic_discount_id)
    .execute(pool);
  return loadByUuid(uuid);
}

async function deleteAutomaticDiscount(uuid: string, context: Record<string, unknown> = {}) {
  const current = await loadByUuid(uuid);
  await del('automatic_discount')
    .where('automatic_discount_id', '=', current.automatic_discount_id)
    .execute(pool);
  return current;
}

/** The names of the automatic discounts that group by this attribute. */
export async function automaticDiscountsUsingAttribute(attributeId: number): Promise<string[]> {
  const rows = await select('name')
    .from('automatic_discount')
    .where(
      'conditions',
      '@>',
      JSON.stringify([{ type: 'same_variant_attribute', attributeId: Number(attributeId) }])
    )
    .execute(pool);
  return rows.map((row: { name: string }) => row.name);
}

const hookableCreate = (data: AutomaticDiscountInput, context: Record<string, unknown> = {}) =>
  hookable(createAutomaticDiscount, context)(data, context);
const hookableUpdate = (uuid: string, data: AutomaticDiscountInput, context: Record<string, unknown> = {}) =>
  hookable(updateAutomaticDiscount, context)(uuid, data, context);
const hookableDelete = (uuid: string, context: Record<string, unknown> = {}) =>
  hookable(deleteAutomaticDiscount, context)(uuid, context);

export {
  hookableCreate as createAutomaticDiscount,
  hookableUpdate as updateAutomaticDiscount,
  hookableDelete as deleteAutomaticDiscount
};
