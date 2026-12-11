import { OPERATION_MAP } from '../../../lib/util/filterOperationMap.js';

export default async function registerDefaultRegistrationCollectionFilters(this: any) {
  const { isAdmin } = this;
  const defaultFilters = [
    {
      key: 'keyword',
      operation: ['eq'],
      callback: (query: any, operation: string, value: string, currentFilters: any[]) => {
        query
          .andWhere('product_description.name', 'ILIKE', `%${value}%`);
        currentFilters.push({
          key: 'keyword',
          operation,
          value
        });
      }
    },
    {
      key: 'name',
      operation: ['like'],
      callback: (query: any, operation: string, value: string, currentFilters: any[]) => {
        query.andWhere(
          'participant.first_name',
          OPERATION_MAP[operation],
          `%${value}%`
        );
        currentFilters.push({
          key: 'name',
          operation,
          value
        });
      }
    },
    {
      key: 'product_uuid',
      operation: ['eq'],
      callback: (query: any, operation: string, value: string, currentFilters: any[]) => {
        query.andWhere('product.uuid', '=', value);
        currentFilters.push({ key: 'product_uuid', operation, value });
      }
    },
    {
      // "Show cancelled" (cancelled=1): the resolvers then leave cancelled
      // registrations in (see showsCancelled). Recorded here so the grid
      // knows the checkbox is on; the export ignores it (#228).
      key: 'cancelled',
      operation: ['eq'],
      callback: (_query: any, operation: string, value: string, currentFilters: any[]) => {
        if (value === '1') {
          currentFilters.push({ key: 'cancelled', operation, value });
        }
      }
    },
    {
      key: 'variant_uuid',
      operation: ['eq'],
      callback: (query: any, operation: string, value: string, currentFilters: any[]) => {
        query.andWhere('product_variant.uuid', '=', value);
        currentFilters.push({ key: 'variant_uuid', operation, value });
      }
    }
  ];

  return defaultFilters;
}
