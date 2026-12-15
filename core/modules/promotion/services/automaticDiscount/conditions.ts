import { parseDateText } from '../../../../lib/util/dateText.js';

// The conditions an automatic discount can have (ADR-0016). The organiser
// adds them from a list, each at most once; together they must all be met.
// A new condition is a new entry in CONDITION_TYPES, not a new page.

/** One registration line of the cart, as the conditions see it. */
export interface DiscountLine {
  id: string;
  /** The line's price before any discount (member price included). */
  price: number;
  /** Who the registration is for: the same participant gives the same key. */
  participant: string | null;
  variantId: number | null;
}

export interface ConditionContext {
  /** The day the order is placed, as YYYY-MM-DD in the shop's timezone. */
  today: string;
  /** The option a variant has for a variant attribute, or null. */
  optionOf(attributeId: number, variantId: number | null): number | null;
}

export interface OrderPlacedBetweenCondition {
  type: 'order_placed_between';
  /** YYYY-MM-DD, or null for "from any day". */
  from: string | null;
  /** YYYY-MM-DD, or null for "until any day". The day itself counts. */
  to: string | null;
}

export interface SameVariantAttributeCondition {
  type: 'same_variant_attribute';
  attributeId: number;
}

export type AutomaticDiscountCondition = OrderPlacedBetweenCondition | SameVariantAttributeCondition;

export class AutomaticDiscountError extends Error {}

interface ConditionType<C extends AutomaticDiscountCondition> {
  type: C['type'];
  /** The label in the "Add condition" list. */
  label: string;
  /**
   * Conditions run from low to high stage, each on the lines the previous one
   * left. Conditions that only filter come before the ones that group, so a
   * group is formed from lines that qualify otherwise.
   */
  stage: number;
  /** The condition as stored, from what the admin form posted. Throws when invalid. */
  normalize(input: Record<string, unknown>): C;
  /** The lines that still qualify. */
  filter(lines: DiscountLine[], condition: C, context: ConditionContext): DiscountLine[];
}

function optionalDate(value: unknown, label: string): string | null {
  if (value === undefined || value === null || String(value).trim() === '') {
    return null;
  }
  const date = parseDateText(String(value));
  if (!date) {
    throw new AutomaticDiscountError(`${label} must be a date (DD-MM-YYYY)`);
  }
  return date;
}

const orderPlacedBetween: ConditionType<OrderPlacedBetweenCondition> = {
  type: 'order_placed_between',
  label: 'Order placed between',
  stage: 10,
  normalize(input) {
    const from = optionalDate(input.from, 'Start date');
    const to = optionalDate(input.to, 'End date');
    if (!from && !to) {
      throw new AutomaticDiscountError('Order placed between needs a start date, an end date or both');
    }
    if (from && to && to < from) {
      throw new AutomaticDiscountError('The end date is before the start date');
    }
    return { type: 'order_placed_between', from, to };
  },
  filter(lines, condition, context) {
    if (condition.from && context.today < condition.from) return [];
    if (condition.to && context.today > condition.to) return [];
    return lines;
  }
};

/**
 * Groups the lines by the option of one variant attribute (e.g. the same
 * "Periode"). In each group every participant counts once, and the most
 * expensive registration pays full price: only the other participants
 * qualify. A line whose variant has no option for the attribute never counts.
 */
const sameVariantAttribute: ConditionType<SameVariantAttributeCondition> = {
  type: 'same_variant_attribute',
  label: 'Only extra participants with the same',
  stage: 100,
  normalize(input) {
    const attributeId = Number(input.attributeId);
    if (!Number.isInteger(attributeId) || attributeId <= 0) {
      throw new AutomaticDiscountError('Choose a variant attribute');
    }
    return { type: 'same_variant_attribute', attributeId };
  },
  filter(lines, condition, context) {
    const groups = new Map<number, DiscountLine[]>();
    lines.forEach((line) => {
      const option = context.optionOf(condition.attributeId, line.variantId);
      if (option === null) return;
      groups.set(option, [...(groups.get(option) ?? []), line]);
    });

    const qualifying = new Set<string>();
    groups.forEach((group) => {
      // Highest price first; equal prices keep the cart order.
      const sorted = [...group].sort((a, b) => b.price - a.price);
      const seen = new Set<string>();
      sorted.forEach((line, index) => {
        const participant = line.participant ?? `line:${line.id}`;
        if (seen.has(participant)) return;
        seen.add(participant);
        if (index > 0) qualifying.add(line.id);
      });
    });
    return lines.filter((line) => qualifying.has(line.id));
  }
};

export const CONDITION_TYPES = [orderPlacedBetween, sameVariantAttribute] as const;

export function conditionType(type: unknown): (typeof CONDITION_TYPES)[number] | undefined {
  return CONDITION_TYPES.find((c) => c.type === type);
}

/**
 * The conditions as stored, from what the admin form posted: each type once,
 * unknown types refused.
 */
export function normalizeConditions(input: unknown): AutomaticDiscountCondition[] {
  if (input === undefined || input === null) return [];
  if (!Array.isArray(input)) {
    throw new AutomaticDiscountError('Conditions must be a list');
  }
  const seen = new Set<string>();
  return input.map((raw) => {
    const condition = (raw ?? {}) as Record<string, unknown>;
    const type = conditionType(condition.type);
    if (!type) {
      throw new AutomaticDiscountError(`Unknown condition "${String(condition.type)}"`);
    }
    if (seen.has(type.type)) {
      throw new AutomaticDiscountError(`"${type.label}" can only be added once`);
    }
    seen.add(type.type);
    return type.normalize(condition);
  });
}

/** The lines that meet every condition. An unknown condition matches nothing. */
export function linesMeetingConditions(
  lines: DiscountLine[],
  conditions: AutomaticDiscountCondition[],
  context: ConditionContext
): DiscountLine[] {
  const ordered = conditions
    .map((condition) => ({ condition, type: conditionType(condition.type) }))
    .sort((a, b) => (a.type?.stage ?? 0) - (b.type?.stage ?? 0));
  let remaining = lines;
  for (const { condition, type } of ordered) {
    if (!type) return [];
    remaining = (type.filter as (l: DiscountLine[], c: AutomaticDiscountCondition, x: ConditionContext) => DiscountLine[])(
      remaining,
      condition,
      context
    );
  }
  return remaining;
}
