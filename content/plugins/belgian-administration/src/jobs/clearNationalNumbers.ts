import { commit, rollback, startTransaction } from '@evershop/postgres-query-builder';
import { error, getConnection, info } from '../core.js';
import { clearNationalNumbers } from '../services/fiscalAttest/clearing.js';

/**
 * Weekly (#251, ADR-0012): clear the national numbers of closed income years
 * and of participants and customers without a recent camp. One transaction,
 * so a failure changes nothing; the next run catches up.
 */
export default async function clearNationalNumbersJob(): Promise<void> {
  const connection = await getConnection();
  try {
    await startTransaction(connection);
    const result = await clearNationalNumbers(connection as any);
    await commit(connection);
    const years = result.years.map((y) => y.year).join(', ');
    if (years || result.participants || result.customers || result.carts) {
      info(
        `National number clearing: years ${years || '-'}, ${result.participants} participant(s), ` +
          `${result.customers} customer(s), ${result.carts} cart(s)`
      );
    }
  } catch (e) {
    await rollback(connection);
    error(e);
  }
}
