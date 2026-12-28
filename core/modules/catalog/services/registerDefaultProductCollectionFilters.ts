import { SelectQuery } from '@evershop/postgres-query-builder';
import uniqid from 'uniqid';
import { OPERATION_MAP } from '../../../lib/util/filterOperationMap.js';
import { getValueSync } from '../../../lib/util/registry.js';
import { PRODUCT_STOCK } from './product/productStock.js';
import { orderByDefault, orderByDisplayOrder } from './productSortOrder.js';

interface CurrentFilter {
  key: string;
  operation: string;
  value: string;
}

interface FilterableAttribute {
  attribute_id: number;
  attribute_code: string;
}

interface ProductCollectionFilter {
  key: string;
  operation: string[];
  callback: (
    query: SelectQuery,
    operation: string,
    value: string,
    currentFilters: CurrentFilter[]
  ) => void;
}

type SortFunction = (
  query: SelectQuery,
  operation: string
) => SelectQuery;

export default async function registerDefaultProductCollectionFilters(
  this: {
    filterableAttributes: FilterableAttribute[];
    isAdmin: boolean;
  }
): Promise<ProductCollectionFilter[]> {
  const { filterableAttributes, isAdmin } = this;

  // List of default supported filters
  const defaultFilters: ProductCollectionFilter[] = [
    {
      key: 'keyword',
      operation: ['eq'],
      callback: (query, operation, filterValue, currentFilters) => {
        const keyword = (filterValue ?? '').trim();
        if (!keyword) {
          return;
        }
        const where = query.getWhere();
        // The query builder only substitutes the first occurrence of each
        // binding key, so every placeholder needs its own key.
        const id = uniqid();
        const nameKey = `keyword_name_${id}`;
        const skuKey = `keyword_sku_${id}`;
        const ftsKey = `keyword_fts_${id}`;
        // Escape LIKE wildcards so the keyword is matched literally
        const likeValue = `%${keyword.replace(/[\\%_]/g, '\\$&')}%`;

        if (isAdmin) {
          // Admin grids: case-insensitive partial match on the title or SKU
          where.addRaw(
            'AND',
            `(product_description.name ILIKE :${nameKey} OR product.sku ILIKE :${skuKey})`,
            {
              [nameKey]: likeValue,
              [skuKey]: likeValue
            }
          );
        } else {
          // Storefront: keep full-text search (name + description) and also
          // allow a case-insensitive partial match on the product title
          where.addRaw(
            'AND',
            `(to_tsvector('simple', product_description.name || ' ' || product_description.description) @@ websearch_to_tsquery('simple', :${ftsKey}) OR product_description.name ILIKE :${nameKey})`,
            {
              [ftsKey]: keyword,
              [nameKey]: likeValue
            }
          );
        }

        currentFilters.push({
          key: 'keyword',
          operation,
          value: filterValue
        });
      }
    },
    {
      key: 'min_price',
      operation: ['eq'],
      callback: (query, operation, filterValue, currentFilters) => {
        const price = parseFloat(filterValue);

        if (!Number.isNaN(price) && price > 0) {
          query.andWhere(
            'product.price',
            '>=',
            price
          );

          currentFilters.push({
            key: 'min_price',
            operation,
            value: filterValue
          });
        }
      }
    },
    {
      key: 'max_price',
      operation: ['eq'],
      callback: (query, operation, filterValue, currentFilters) => {
        const price = parseFloat(filterValue);

        if (!Number.isNaN(price) && price > 0) {
          query.andWhere(
            'product.price',
            '<=',
            price
          );

          currentFilters.push({
            key: 'max_price',
            operation,
            value: filterValue
          });
        }
      }
    },
    {
      key: 'name',
      operation: ['like'],
      callback: (query, operation, filterValue, currentFilters) => {
        query.andWhere(
          'product_description.name',
          OPERATION_MAP[operation],
          `%${filterValue}%`
        );

        currentFilters.push({
          key: 'name',
          operation,
          value: filterValue
        });
      }
    },
    {
      key: 'qty',
      operation: ['eq', 'gteq', 'lteq'],
      callback: (query, operation, filterValue, currentFilters) => {
        query.andWhere(
          'product_inventory.qty',
          OPERATION_MAP[operation],
          parseFloat(filterValue) || 0
        );

        currentFilters.push({
          key: 'qty',
          operation,
          value: filterValue
        });
      }
    },
    {
      key: 'sku',
      operation: ['like', 'in'],
      callback: (query, operation, filterValue, currentFilters) => {
        query.andWhere(
          'product.sku',
          OPERATION_MAP[operation],
          filterValue.split(',')
        );

        currentFilters.push({
          key: 'sku',
          operation,
          value: filterValue
        });
      }
    },
    {
      key: 'status',
      operation: ['eq'],
      callback: (query, operation, filterValue, currentFilters) => {
        query.andWhere(
          'product.status',
          OPERATION_MAP[operation],
          filterValue
        );

        currentFilters.push({
          key: 'status',
          operation,
          value: filterValue
        });
      }
    },
    {
      key: 'manage_registrations',
      operation: ['eq'],
      callback: (query, operation, filterValue, currentFilters) => {
        query.andWhere(
          'product.manage_registrations',
          OPERATION_MAP[operation],
          filterValue
        );

        currentFilters.push({
          key: 'manage_registrations',
          operation,
          value: filterValue
        });
      }
    },
    {
      key: 'type',
      operation: ['eq'],
      callback: (query, operation, filterValue, currentFilters) => {
        if (
          !['simple', 'configurable'].includes(filterValue)
        ) {
          return;
        }

        // product.type is maintained by the variant service ('simple' until
        // a second variant is added, then 'configurable').
        query.andWhere('product.type', '=', filterValue);

        currentFilters.push({
          key: 'type',
          operation,
          value: filterValue
        });
      }
    },
    {
      key: 'cat',
      operation: ['eq', 'in', 'nin'],
      callback: (query, operation, filterValue, currentFilters) => {
        query.andWhere(
          'product.category_id',
          OPERATION_MAP[operation],
          ['in', 'nin'].includes(operation)
            ? filterValue.split(',')
            : filterValue
        );

        currentFilters.push({
          key: 'cat',
          operation,
          value: filterValue
        });
      }
    },
    {
      key: 'ob',
      operation: ['eq'],
      callback: (query, operation, filterValue, currentFilters) => {
        const productSortBy = getValueSync<
          Record<string, SortFunction>
        >(
          'productCollectionSortBy',
          {
            price: (query) =>
              query.orderBy('product.price'),

            name: (query) =>
              query.orderBy('product_description.name'),

            qty: (query) =>
              // Stock (#242), not the legacy product counter
              query.orderBy(PRODUCT_STOCK),

            status: (query) =>
              query.orderBy('product.status'),

            display_order: (query) =>
              orderByDisplayOrder(query)
          },
          {
            isAdmin
          }
        );

        if (productSortBy[filterValue]) {
          productSortBy[filterValue](
            query,
            operation
          );

          currentFilters.push({
            key: 'ob',
            operation,
            value: filterValue
          });
        } else {
          orderByDefault(query, isAdmin);
        }
      }
    }
  ];

  // Attribute filters
  filterableAttributes.forEach((attribute) => {
    defaultFilters.push({
      key: attribute.attribute_code,
      operation: ['in'],
      callback: (
        query,
        operation,
        filterValue,
        currentFilters
      ) => {
        // Split the value by comma and only get positive integers
        const values = filterValue
          .split(',')
          .map((v) => parseInt(v, 10))
          .filter((v) => Number.isInteger(v) && v > 0);

        if (values.length === 0) {
          return;
        }

        // Match the option on the product itself or on one of its variants
        // (variant attributes such as kampweek live in variant_attribute_value).
        // Only parsed positive integers are inlined, so this is injection safe.
        const attributeId = Number(attribute.attribute_id);
        const optionList = values.join(',');
        query.getWhere().addRaw(
          'AND',
          `(EXISTS (SELECT 1 FROM product_attribute_value_index pavi
                     WHERE pavi.product_id = product.product_id
                       AND pavi.attribute_id = ${attributeId}
                       AND pavi.option_id IN (${optionList}))
            OR EXISTS (SELECT 1 FROM variant_attribute_value vav
                        JOIN product_variant pv ON pv.product_variant_id = vav.variant_id
                       WHERE pv.product_id = product.product_id
                         AND vav.attribute_id = ${attributeId}
                         AND vav.option_id IN (${optionList})))`,
          {}
        );

        currentFilters.push({
          key: attribute.attribute_code,
          operation,
          value: filterValue
        });
      }
    });
  });

  return defaultFilters;
}