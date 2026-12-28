// How product lists are ordered (ADR-0017).
//
// The query builder keeps one ORDER BY column: every orderBy() call replaces
// the previous one, and `od` only flips that column's direction. So the
// tie-break is added by wrapping the builder's own OrderBy, which still
// renders the chosen column and direction, then appends the tie-break.

const PRODUCT_ID = '"product"."product_id"';

class NewestFirstOnTies {
  constructor(private inner: any) {}

  get _field() {
    return this.inner._field;
  }

  get _direction() {
    return this.inner._direction;
  }

  // Set by the builder's orderDirection(), which `od` uses
  set _direction(direction: string) {
    this.inner._direction = direction;
  }

  add(field: string, direction?: string) {
    this.inner.add(field, direction);
    return this;
  }

  render(): string {
    const orderBy = this.inner.render();
    if (!orderBy || this.inner._field === PRODUCT_ID) {
      return orderBy;
    }
    return `${orderBy}, ${PRODUCT_ID} DESC`;
  }

  clone() {
    return new NewestFirstOnTies(this.inner.clone());
  }
}

/**
 * Products that sort the same (same display order, same price, ...) show
 * newest first, so they keep one order between page loads and never repeat
 * across pages. Whatever column is sorted on later keeps this tie-break.
 */
export function breakTiesNewestFirst(query: any): void {
  if (!(query._orderBy instanceof NewestFirstOnTies)) {
    query._orderBy = new NewestFirstOnTies(query._orderBy);
  }
}

/** The storefront's default order: lowest display order first. */
export function orderByDisplayOrder<Q>(query: Q): Q {
  return (query as any).orderBy('product.display_order', 'ASC');
}

/** The admin's default order: newest first. */
export function orderByNewest<Q>(query: Q): Q {
  return (query as any).orderBy('product.product_id', 'DESC');
}

/** The default order of a product list: the display order on the storefront, newest first in the admin. */
export function orderByDefault<Q>(query: Q, isAdmin: boolean): Q {
  return isAdmin ? orderByNewest(query) : orderByDisplayOrder(query);
}
