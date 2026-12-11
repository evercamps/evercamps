import { execute } from '@evershop/postgres-query-builder';

// #244, ADR-0014: a registration a logged-in customer added for one of their
// own participants remembers which one, so the order uses that participant
// and replaces its answers. No foreign key: the participant table belongs to
// the camp module, and the order checks the participant again anyway.
export default async (connection: any) => {
  await execute(
    connection,
    `ALTER TABLE cart_item_registration ADD COLUMN IF NOT EXISTS participant_id INT NULL`
  );
};
