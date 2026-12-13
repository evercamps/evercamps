import { execute } from '@evershop/postgres-query-builder';

// #272: a refund row (payment_action 'refund') can wait for the payment
// provider. Mollie confirms a refund later through its webhook: until then the
// row is 'pending'. A refund Mollie gives up on is 'failed' and counts for
// nothing. Every other row (payments, Stripe and offline refunds) is
// 'confirmed' straight away, and so is every row written before this.
export default async (connection: any) => {
  await execute(
    connection,
    `ALTER TABLE payment_transaction
     ADD COLUMN IF NOT EXISTS status varchar NOT NULL DEFAULT 'confirmed'`
  );
  await execute(
    connection,
    `ALTER TABLE payment_transaction DROP CONSTRAINT IF EXISTS "PAYMENT_TRANSACTION_STATUS_CHECK"`
  );
  await execute(
    connection,
    `ALTER TABLE payment_transaction ADD CONSTRAINT "PAYMENT_TRANSACTION_STATUS_CHECK"
     CHECK ("status" IN ('pending', 'confirmed', 'failed'))`
  );
};
