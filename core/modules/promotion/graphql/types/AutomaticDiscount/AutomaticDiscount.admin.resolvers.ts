import { select } from '@evershop/postgres-query-builder';
import { buildUrl } from '../../../../../lib/router/buildUrl.js';
import { camelCase } from '../../../../../lib/util/camelCase.js';
import { formatDateText } from '../../../../../lib/util/dateText.js';
import {
  AutomaticDiscountCondition,
  CONDITION_TYPES
} from '../../../services/automaticDiscount/conditions.js';

interface AutomaticDiscountRow {
  automaticDiscountId: number;
  uuid: string;
  conditions: AutomaticDiscountCondition[] | string | null;
}

function conditionsOf(row: AutomaticDiscountRow): AutomaticDiscountCondition[] {
  const raw = row.conditions;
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

async function describe(condition: AutomaticDiscountCondition, pool: any): Promise<string> {
  if (condition.type === 'order_placed_between') {
    const { from, to } = condition;
    if (from && to) return `Order placed between ${formatDateText(from)} and ${formatDateText(to)}`;
    if (from) return `Order placed from ${formatDateText(from)}`;
    return `Order placed until ${formatDateText(to as string)}`;
  }
  if (condition.type === 'same_variant_attribute') {
    const attribute = await select('attribute_name')
      .from('attribute')
      .where('attribute_id', '=', condition.attributeId)
      .load(pool);
    return `Extra participants with the same ${attribute?.attribute_name ?? '(deleted attribute)'}`;
  }
  return 'Unknown condition';
}

export default {
  Query: {
    automaticDiscount: async (_: unknown, { id }: { id: number }, { pool }: { pool: any }) => {
      if (!id) return null;
      const row = await select().from('automatic_discount').where('automatic_discount_id', '=', id).load(pool);
      return row ? camelCase(row) : null;
    },
    automaticDiscounts: async (_: unknown, __: unknown, { pool, user }: { pool: any; user: unknown }) => {
      if (!user) return [];
      const rows = await select().from('automatic_discount').orderBy('automatic_discount_id', 'ASC').execute(pool);
      return rows.map((row: Record<string, unknown>) => camelCase(row));
    },
    automaticDiscountConditionTypes: () => CONDITION_TYPES.map(({ type, label }) => ({ type, label }))
  },
  AutomaticDiscount: {
    amount: ({ amount }: { amount: unknown }) => Number(amount) || 0,
    conditions: (row: AutomaticDiscountRow) => conditionsOf(row),
    conditionSummary: async (row: AutomaticDiscountRow, _: unknown, { pool }: { pool: any }) => {
      const conditions = conditionsOf(row);
      if (conditions.length === 0) return 'Every registration';
      return (await Promise.all(conditions.map((c) => describe(c, pool)))).join(' · ');
    },
    editUrl: ({ uuid }: AutomaticDiscountRow) => buildUrl('automaticDiscountEdit', { id: uuid }),
    updateApi: ({ uuid }: AutomaticDiscountRow) => buildUrl('updateAutomaticDiscount', { id: uuid }),
    deleteApi: ({ uuid }: AutomaticDiscountRow) => buildUrl('deleteAutomaticDiscount', { id: uuid })
  }
};
