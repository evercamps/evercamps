import React from 'react';
import { _ } from '../../../../../../lib/locale/translate/_.js';

export function SoldOut(): React.ReactElement {
  return <div className="product-sold-out-listing text-sm text-critical">{_('Sold out')}</div>;
}
