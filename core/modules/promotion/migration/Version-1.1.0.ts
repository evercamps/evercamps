import { execute } from '@evershop/postgres-query-builder';

// Automatic discounts (ADR-0016): their own table, and on every cart and
// order line the part of `discount_amount` that comes from them. The line's
// `discount_amount` stays the total discount (automatic + coupon), so tax,
// line totals and fiscal attests don't change. The cart and the order keep a
// copy of each automatic discount that applied: [{ uuid, name, amount }].
export default async (connection: any) => {
  await execute(
    connection,
    `CREATE TABLE IF NOT EXISTS "automatic_discount" (
  "automatic_discount_id" INT GENERATED ALWAYS AS IDENTITY (START WITH 1 INCREMENT BY 1) PRIMARY KEY,
  "uuid" UUID NOT NULL DEFAULT gen_random_uuid (),
  "name" varchar NOT NULL,
  "amount" decimal(12,4) NOT NULL,
  "status" boolean NOT NULL DEFAULT TRUE,
  "combines" boolean NOT NULL DEFAULT TRUE,
  "conditions" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "created_at" TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AUTOMATIC_DISCOUNT_UUID_UNIQUE" UNIQUE ("uuid"),
  CONSTRAINT "AUTOMATIC_DISCOUNT_POSITIVE_AMOUNT" CHECK ("amount" >= 0)
)`
  );

  for (const table of ['cart_item', 'order_item']) {
    await execute(
      connection,
      `ALTER TABLE "${table}"
       ADD COLUMN IF NOT EXISTS "automatic_discount_amount" decimal(12,4) NOT NULL DEFAULT 0`
    );
  }

  for (const table of ['cart', 'order']) {
    await execute(
      connection,
      `ALTER TABLE "${table}"
       ADD COLUMN IF NOT EXISTS "automatic_discount_amount" decimal(12,4) NOT NULL DEFAULT 0,
       ADD COLUMN IF NOT EXISTS "automatic_discounts" jsonb NOT NULL DEFAULT '[]'::jsonb`
    );
  }
};
