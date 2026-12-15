import { describe, expect, it } from '@jest/globals';
import {
  AutomaticDiscountRule,
  calculateAutomaticDiscounts
} from '../../services/automaticDiscount/calculateAutomaticDiscounts.js';
import {
  AutomaticDiscountError,
  ConditionContext,
  DiscountLine,
  normalizeConditions
} from '../../services/automaticDiscount/conditions.js';

// Automatic discounts (ADR-0016): a fixed amount off each registration whose
// line meets all conditions.

const PERIODE = 7;
const WEEK3 = 31;
const WEEK5 = 51;

// variant id → option of "Periode"
const periodOf: Record<number, number> = { 1: WEEK3, 2: WEEK3, 3: WEEK5, 4: WEEK3 };

function context(today = '2027-02-15'): ConditionContext {
  return {
    today,
    optionOf: (attributeId, variantId) =>
      attributeId === PERIODE && variantId !== null ? periodOf[variantId] ?? null : null
  };
}

function line(id: string, price: number, participant: string, variantId: number | null): DiscountLine {
  return { id, price, participant, variantId };
}

function rule(overrides: Partial<AutomaticDiscountRule> = {}): AutomaticDiscountRule {
  return { uuid: 'r1', name: 'Broer/zus-korting', amount: 10, combines: true, conditions: [], ...overrides };
}

const sibling = (overrides: Partial<AutomaticDiscountRule> = {}) =>
  rule({ conditions: [{ type: 'same_variant_attribute', attributeId: PERIODE }], ...overrides });

const earlyBird = (overrides: Partial<AutomaticDiscountRule> = {}) =>
  rule({
    uuid: 'eb',
    name: 'Early bird',
    amount: 15,
    conditions: [{ type: 'order_placed_between', from: null, to: '2027-03-31' }],
    ...overrides
  });

const amounts = (result: ReturnType<typeof calculateAutomaticDiscounts>) =>
  Object.fromEntries(result.lineAmounts);

describe('without conditions', () => {
  it('takes the amount off every registration', () => {
    const result = calculateAutomaticDiscounts(
      [line('a', 180, 'lou', 1), line('b', 150, 'mia', 3)],
      [rule({ amount: 5 })],
      context()
    );
    expect(amounts(result)).toEqual({ a: 5, b: 5 });
    expect(result.applied).toEqual([{ uuid: 'r1', name: 'Broer/zus-korting', amount: 10 }]);
  });

  it('never takes a line below zero', () => {
    const result = calculateAutomaticDiscounts([line('a', 4, 'lou', 1)], [rule()], context());
    expect(amounts(result)).toEqual({ a: 4 });
  });

  it('ignores a discount of zero', () => {
    const result = calculateAutomaticDiscounts([line('a', 180, 'lou', 1)], [rule({ amount: 0 })], context());
    expect(amounts(result)).toEqual({ a: 0 });
    expect(result.applied).toEqual([]);
  });
});

describe('only extra participants with the same variant attribute', () => {
  it('gives every participant after the first in the same option the discount, per option', () => {
    // Three siblings in week 3, two of them also in week 5
    const result = calculateAutomaticDiscounts(
      [
        line('lou3', 180, 'lou', 1),
        line('mia3', 150, 'mia', 2),
        line('noa3', 150, 'noa', 4),
        line('lou5', 150, 'lou', 3),
        line('mia5', 150, 'mia', 3)
      ],
      [sibling()],
      context()
    );
    expect(amounts(result)).toEqual({ lou3: 0, mia3: 10, noa3: 10, lou5: 0, mia5: 10 });
    expect(result.applied[0].amount).toBe(30);
  });

  it('lets the most expensive registration pay full price, whatever the cart order', () => {
    const result = calculateAutomaticDiscounts(
      [line('cheap', 150, 'mia', 2), line('dear', 180, 'lou', 1)],
      [sibling()],
      context()
    );
    expect(amounts(result)).toEqual({ cheap: 10, dear: 0 });
  });

  it('counts the same participant once', () => {
    // Lou in two camps in week 3, Mia in one
    const result = calculateAutomaticDiscounts(
      [line('lou-a', 180, 'lou', 1), line('lou-b', 150, 'lou', 2), line('mia', 150, 'mia', 4)],
      [sibling()],
      context()
    );
    expect(amounts(result)).toEqual({ 'lou-a': 0, 'lou-b': 0, mia: 10 });
  });

  it('gives nothing for different options', () => {
    const result = calculateAutomaticDiscounts(
      [line('a', 180, 'lou', 1), line('b', 150, 'mia', 3)],
      [sibling()],
      context()
    );
    expect(amounts(result)).toEqual({ a: 0, b: 0 });
  });

  it('never counts a line whose variant has no option for the attribute', () => {
    const result = calculateAutomaticDiscounts(
      [line('a', 180, 'lou', 1), line('b', 150, 'mia', 99), line('c', 150, 'noa', null)],
      [sibling()],
      context()
    );
    expect(amounts(result)).toEqual({ a: 0, b: 0, c: 0 });
  });
});

describe('order placed between', () => {
  it('applies on the start and end day and between', () => {
    const condition = [{ type: 'order_placed_between' as const, from: '2027-01-01', to: '2027-03-31' }];
    ['2027-01-01', '2027-02-15', '2027-03-31'].forEach((today) => {
      const result = calculateAutomaticDiscounts([line('a', 180, 'lou', 1)], [rule({ conditions: condition })], context(today));
      expect(amounts(result)).toEqual({ a: 10 });
    });
  });

  it('does not apply before the start or after the end', () => {
    const condition = [{ type: 'order_placed_between' as const, from: '2027-01-01', to: '2027-03-31' }];
    ['2026-12-31', '2027-04-01'].forEach((today) => {
      const result = calculateAutomaticDiscounts([line('a', 180, 'lou', 1)], [rule({ conditions: condition })], context(today));
      expect(amounts(result)).toEqual({ a: 0 });
    });
  });

  it('combines with the same-attribute condition', () => {
    const rules = [
      sibling({ conditions: [
        { type: 'same_variant_attribute', attributeId: PERIODE },
        { type: 'order_placed_between', from: null, to: '2027-03-31' }
      ] })
    ];
    const lines = [line('a', 180, 'lou', 1), line('b', 150, 'mia', 2)];
    expect(amounts(calculateAutomaticDiscounts(lines, rules, context('2027-03-01')))).toEqual({ a: 0, b: 10 });
    expect(amounts(calculateAutomaticDiscounts(lines, rules, context('2027-04-01')))).toEqual({ a: 0, b: 0 });
  });
});

describe('several automatic discounts on one line', () => {
  it('adds up discounts that combine', () => {
    const result = calculateAutomaticDiscounts(
      [line('a', 180, 'lou', 1), line('b', 150, 'mia', 2)],
      [sibling(), earlyBird()],
      context()
    );
    expect(amounts(result)).toEqual({ a: 15, b: 25 });
    expect(result.applied).toEqual([
      { uuid: 'r1', name: 'Broer/zus-korting', amount: 10 },
      { uuid: 'eb', name: 'Early bird', amount: 30 }
    ]);
  });

  it('adds only the largest of those that do not combine, on top of the ones that do', () => {
    const result = calculateAutomaticDiscounts(
      [line('a', 180, 'lou', 1), line('b', 150, 'mia', 2)],
      [
        sibling({ uuid: 's10', combines: false }),
        sibling({ uuid: 's12', amount: 12, combines: false }),
        earlyBird()
      ],
      context()
    );
    expect(amounts(result)).toEqual({ a: 15, b: 27 });
    expect(result.applied.map((a) => [a.uuid, a.amount])).toEqual([
      ['s12', 12],
      ['eb', 30]
    ]);
  });

  it('caps the total at the line price, largest discount first', () => {
    const result = calculateAutomaticDiscounts(
      [line('a', 20, 'lou', 1), line('b', 20, 'mia', 2)],
      [sibling(), earlyBird()],
      context()
    );
    expect(amounts(result)).toEqual({ a: 15, b: 20 });
    expect(result.applied.map((a) => [a.uuid, a.amount])).toEqual([
      ['r1', 5],
      ['eb', 30]
    ]);
  });
});

describe('normalizeConditions', () => {
  it('stores dates typed as DD-MM-YYYY as YYYY-MM-DD', () => {
    expect(normalizeConditions([{ type: 'order_placed_between', from: '01-01-2027', to: '' }])).toEqual([
      { type: 'order_placed_between', from: '2027-01-01', to: null }
    ]);
  });

  it('refuses a date range without dates, an end before the start, or a bad date', () => {
    expect(() => normalizeConditions([{ type: 'order_placed_between' }])).toThrow(AutomaticDiscountError);
    expect(() =>
      normalizeConditions([{ type: 'order_placed_between', from: '31-03-2027', to: '01-01-2027' }])
    ).toThrow('before the start');
    expect(() => normalizeConditions([{ type: 'order_placed_between', from: '31-02-2027' }])).toThrow('DD-MM-YYYY');
  });

  it('needs an attribute for the same-attribute condition', () => {
    expect(normalizeConditions([{ type: 'same_variant_attribute', attributeId: '7' }])).toEqual([
      { type: 'same_variant_attribute', attributeId: 7 }
    ]);
    expect(() => normalizeConditions([{ type: 'same_variant_attribute' }])).toThrow('variant attribute');
  });

  it('refuses unknown conditions and the same condition twice', () => {
    expect(() => normalizeConditions([{ type: 'bogus' }])).toThrow('Unknown condition');
    expect(() =>
      normalizeConditions([
        { type: 'same_variant_attribute', attributeId: 7 },
        { type: 'same_variant_attribute', attributeId: 8 }
      ])
    ).toThrow('only be added once');
  });
});
