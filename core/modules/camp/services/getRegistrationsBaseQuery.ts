import { select, SelectQuery, sql } from '@evershop/postgres-query-builder';
import { variantLabelSql } from '../../catalog/services/product/variantLabel.js';

export const getRegistrationsBaseQuery = (): SelectQuery => {
  const query = select(
    'registration.registration_id',
    'registration.uuid',
    'registration.registration_participant_id',
    'registration.registration_product_id',
    'registration.product_variant_id',
    'registration.created_at',
    'registration.status',
    'registration.canceled_at',
    'registration.cancel_reason',
    'registration.cancel_note',
    'product.product_id',
    'product.sku',
    'product_description.name',
    'product_image.thumb_image',
    'participant.first_name',
    'participant.last_name',
    'participant.membership_number'
  ).from('registration');

  query
    .leftJoin('product')
    .on(
      'registration.registration_product_id',
      '=',
      'product.product_id'
    );

  query
    .leftJoin('product_variant')
    .on(
      'registration.product_variant_id',
      '=',
      'product_variant.product_variant_id'
    );

  // Aliased so camelCase() returns variantLabel / variantSku / variantPrice.
  // The label is the variant's name: its options (GLOSSARY "Variant").
  query.select(sql(variantLabelSql('registration.product_variant_id')), 'variant_label');
  query.select('product_variant.sku', 'variant_sku');
  query.select('product_variant.price', 'variant_price');

  query
    .leftJoin('product_description')
    .on(
      'product_description.product_description_product_id',
      '=',
      'product.product_id'
    );

  query
    .leftJoin('product_image')
    .on(
      'product_image.product_image_product_id',
      '=',
      'product.product_id'
    )
    .and('product_image.is_main', '=', true);

  query
    .leftJoin('participant')
    .on(
      'registration.registration_participant_id',
      '=',
      'participant.participant_id'
    );

  return query;
};