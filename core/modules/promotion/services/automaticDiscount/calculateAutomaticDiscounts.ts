import {
  AutomaticDiscountCondition,
  ConditionContext,
  DiscountLine,
  linesMeetingConditions
} from './conditions.js';

// What the automatic discounts take off each registration line (ADR-0016).
//
// Every automatic discount is a fixed amount off each registration whose
// line meets all of its conditions. On one line, all discounts that combine
// add up; of those that don't combine ("Combines with other automatic
// discounts" off) only the largest is added. A line never goes below zero.

export interface AutomaticDiscountRule {
  uuid: string;
  name: string;
  amount: number;
  combines: boolean;
  conditions: AutomaticDiscountCondition[];
}

export interface AppliedAutomaticDiscount {
  uuid: string;
  name: string;
  amount: number;
}

export interface AutomaticDiscountResult {
  /** Line id → total automatic discount on that line. */
  lineAmounts: Map<string, number>;
  /** Each automatic discount that took something off, with its total, in rule order. */
  applied: AppliedAutomaticDiscount[];
}

const cents = (value: number) => Math.round(value * 100) / 100;

export function calculateAutomaticDiscounts(
  lines: DiscountLine[],
  rules: AutomaticDiscountRule[],
  context: ConditionContext
): AutomaticDiscountResult {
  const matching = rules
    .filter((rule) => cents(rule.amount) > 0)
    .map((rule) => ({
      rule,
      lineIds: new Set(linesMeetingConditions(lines, rule.conditions, context).map((l) => l.id))
    }));

  const lineAmounts = new Map<string, number>();
  const totals = new Map<string, number>();

  lines.forEach((line) => {
    const candidates = matching.filter((m) => m.lineIds.has(line.id)).map((m) => m.rule);
    const combining = candidates.filter((rule) => rule.combines);
    const largestOther = candidates
      .filter((rule) => !rule.combines)
      .reduce<AutomaticDiscountRule | null>((best, rule) => (!best || rule.amount > best.amount ? rule : best), null);
    const chosen = [...combining, ...(largestOther ? [largestOther] : [])].sort((a, b) => b.amount - a.amount);

    let left = cents(Math.max(line.price, 0));
    let lineTotal = 0;
    chosen.forEach((rule) => {
      const amount = cents(Math.min(rule.amount, left));
      if (amount <= 0) return;
      left = cents(left - amount);
      lineTotal = cents(lineTotal + amount);
      totals.set(rule.uuid, cents((totals.get(rule.uuid) ?? 0) + amount));
    });
    lineAmounts.set(line.id, lineTotal);
  });

  const applied = rules
    .filter((rule) => (totals.get(rule.uuid) ?? 0) > 0)
    .map((rule) => ({ uuid: rule.uuid, name: rule.name, amount: totals.get(rule.uuid) as number }));

  return { lineAmounts, applied };
}
