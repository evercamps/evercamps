import { execute } from '@evershop/postgres-query-builder';

// National numbers are stored as 11 digits (#226). The admin participant
// page used to store the number as typed (with dots and dashes); every other
// path already kept digits only. Strip everything that is not a digit where
// a stored value has other characters; a value without any digit becomes
// NULL. Valid or not is left to the attest checks (they list invalid numbers).
const COLUMNS: [table: string, column: string][] = [
  ['participant', 'national_number'],
  ['customer', 'national_number'],
  ['cart', 'payer_national_number'],
  ['order_item_registration', 'payer_national_number'],
  ['fiscal_attest_payer', 'national_number']
];

export default async (connection: any) => {
  for (const [table, column] of COLUMNS) {
    await execute(
      connection,
      `UPDATE "${table}"
       SET "${column}" = NULLIF(regexp_replace("${column}", '\\D', '', 'g'), '')
       WHERE "${column}" ~ '\\D'`
    );
  }
};
