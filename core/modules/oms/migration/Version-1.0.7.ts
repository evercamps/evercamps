import { execute } from '@evershop/postgres-query-builder';

// participant.customer_email (camp Version-1.0.7) for participants without a
// customer account: the email of the first order that registered them. A
// participant already shared by several customers keeps the first one;
// splitting those is out of scope (#216).
export default async (connection: any) => {
  await execute(
    connection,
    `UPDATE "participant" p
     SET "customer_email" = first_order.email
     FROM (
       SELECT DISTINCT ON (r.registration_participant_id)
              r.registration_participant_id AS participant_id,
              lower(btrim(o.customer_email)) AS email
       FROM "registration" r
       JOIN "order_item_registration" oir ON oir.registration_id = r.registration_id
       JOIN "order_item" oi ON oi.order_item_id = oir.order_item_id
       JOIN "order" o ON o.order_id = oi.order_item_order_id
       WHERE o.customer_email IS NOT NULL AND btrim(o.customer_email) <> ''
       ORDER BY r.registration_participant_id, o.order_id
     ) first_order
     WHERE p.participant_id = first_order.participant_id
       AND p.customer_email IS NULL`
  );
};
