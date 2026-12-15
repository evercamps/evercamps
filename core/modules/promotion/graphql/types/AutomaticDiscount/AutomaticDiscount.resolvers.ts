// The automatic discounts on a cart or an order (ADR-0016). Read from the
// built cart (an array) or from the database (jsonb, sometimes a string).

interface Applied {
  uuid: string;
  name: string;
  amount: number | string;
}

function appliedList(value: unknown): Applied[] {
  let list = value;
  if (typeof list === 'string') {
    try {
      list = JSON.parse(list);
    } catch {
      return [];
    }
  }
  return Array.isArray(list) ? (list as Applied[]) : [];
}

const amountOf = (value: unknown) => Number(value ?? 0) || 0;

const totals = {
  automaticDiscountAmount: ({ automaticDiscountAmount }: { automaticDiscountAmount?: unknown }) =>
    amountOf(automaticDiscountAmount),
  couponDiscountAmount: ({
    discountAmount,
    automaticDiscountAmount
  }: {
    discountAmount?: unknown;
    automaticDiscountAmount?: unknown;
  }) => Math.max(Math.round((amountOf(discountAmount) - amountOf(automaticDiscountAmount)) * 100) / 100, 0),
  automaticDiscounts: ({ automaticDiscounts }: { automaticDiscounts?: unknown }) =>
    appliedList(automaticDiscounts).map((a) => ({ uuid: a.uuid, name: a.name, amount: amountOf(a.amount) }))
};

const line = {
  automaticDiscountAmount: ({ automaticDiscountAmount }: { automaticDiscountAmount?: unknown }) =>
    amountOf(automaticDiscountAmount)
};

export default {
  Cart: totals,
  Order: totals,
  CartItem: line,
  OrderItem: line
};
