import { pool } from '../../../../../lib/postgres/connection.js';
import {
  getExportableColumns,
  getExportRows
} from '../../../services/registrationExport/index.js';

// The registrations export (#228): admin only (*.admin.graphql), and only
// through the registration export service.
export default {
  Query: {
    registrationExportColumns: async () => getExportableColumns(pool),
    registrationExportRows: async (
      _root: unknown,
      {
        keys,
        filters,
        registrationIds
      }: {
        keys: string[];
        filters?: { key: string; operation: string; value: string }[] | null;
        registrationIds?: number[] | null;
      }
    ) => getExportRows(pool, { keys, filters, registrationIds })
  }
};
