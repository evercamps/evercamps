import React from 'react';
import { _ } from '../../../lib/locale/translate/_.js';

interface Price {
  value: number;
  text: string;
}

interface MemberPriceItem {
  memberPriceApplied?: boolean;
  regularPrice?: Price;
  regularPriceInclTax?: Price;
}

/**
 * Whether a cart line shows its member price as ~~regular~~ member (ADR-0006):
 * it pays the member price and that is lower than the variant's normal price.
 */
export function showsMemberPrice(item: MemberPriceItem, paid: Price): boolean {
  return !!item.memberPriceApplied && !!item.regularPrice && paid.value < item.regularPrice.value;
}

interface Props {
  item: MemberPriceItem;
  /** The price paid, as shown in this column (unit price or line total) */
  paid: Price;
  priceIncludingTax: boolean;
}

/** ~~280~~ 250 with a "Member price" label, in the cart's regular/sale price styles */
export function MemberPrice({ item, paid, priceIncludingTax }: Props) {
  const regular = priceIncludingTax ? item.regularPriceInclTax : item.regularPrice;
  return (
    <div className="member-price">
      <span className="regular-price line-through text-textSubdued">{regular?.text}</span>{' '}
      <span className="sale-price">{paid.text}</span>
      <div className="text-sm text-textSubdued">{_('Member price')}</div>
    </div>
  );
}
