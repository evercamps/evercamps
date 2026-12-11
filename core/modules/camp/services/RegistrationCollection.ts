import { pool } from '../../../lib/postgres/connection.js';
import { camelCase } from '../../../lib/util/camelCase.js';
import { getValue } from '../../../lib/util/registry.js';

// Keys of the pagination filters (defaultPaginationFilters): page, limit,
// order direction and the '*' filter that always applies a page size.
const PAGINATION_FILTER_KEYS = new Set(['page', 'limit', 'od', '*']);

/**
 * Whether the filters ask for cancelled registrations too ("Show cancelled").
 * Without it, only registrations that hold a place are listed (GLOSSARY:
 * Cancelled registration).
 */
export function showsCancelled(filters: any[] = []): boolean {
  return filters.some((f) => f?.key === 'cancelled' && String(f?.value) === '1');
}

/**
 * Applies the registration grid's filters (the registrationCollectionFilters
 * value: keyword, name, product, variant, plus pagination) to a registrations
 * query and returns the filters that were applied. With `paginate: false` the
 * pagination filters are left out, so every matching row is returned (the
 * registrations export, #228).
 */
export async function applyRegistrationFilters(
  query: any,
  filters: any[] = [],
  isAdmin = false,
  { paginate = true }: { paginate?: boolean } = {}
): Promise<any[]> {
  const currentFilters: any[] = [];

  const registrationCollectionFilters = await getValue(
    'registrationCollectionFilters',
    [],
    {
      isAdmin
    }
  );

  registrationCollectionFilters.forEach((filter: any) => {
    if (!paginate && PAGINATION_FILTER_KEYS.has(filter.key)) {
      return;
    }
    const check = filters.find(
      (f) => f.key === filter.key && filter.operation.includes(f.operation)
    );
    if (filter.key === '*' || check) {
      filter.callback(query, check?.operation, check?.value, currentFilters);
    }
  });

  return currentFilters;
}

export class RegistrationCollection {
  private baseQuery: any;
  private totalQuery: any;
  currentFilters: any[];

  constructor(baseQuery: any) {
    this.baseQuery = baseQuery;
    this.currentFilters = [];
    this.baseQuery.orderBy('registration.registration_id', 'DESC');
  }

  async init(filters: any[] = [], isAdmin = false) {
    const currentFilters = await applyRegistrationFilters(this.baseQuery, filters, isAdmin);

    const totalQuery = this.baseQuery.clone();
    totalQuery.select('COUNT(registration.registration_id)', 'total');
    totalQuery.removeOrderBy();
    totalQuery.removeLimit();

    this.currentFilters = currentFilters;
    this.totalQuery = totalQuery;
  }

  async items() {
    const items = await this.baseQuery.execute(pool);
    return items.map((row: any) => camelCase(row));
  }

  async total() {
    const total = await this.totalQuery.execute(pool);
    return total[0].total;
  }
}
