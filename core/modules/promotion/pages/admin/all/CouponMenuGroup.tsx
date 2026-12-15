import { NavigationItemGroup } from '@components/admin/cms/NavigationItemGroup';
import Icon from '@heroicons/react/solid/esm/GiftIcon';
import AutomaticIcon from '@heroicons/react/solid/esm/LightningBoltIcon';
import React from 'react';

interface PromotionMenuGroupProps {
  couponGrid: string;
  automaticDiscountGrid: string;
}

export default function PromotionMenuGroup({ couponGrid, automaticDiscountGrid }: PromotionMenuGroupProps) {
  return (
    <NavigationItemGroup
      id="couponMenuGroup"
      name="Promotion"
      items={[
        {
          Icon,
          url: couponGrid,
          title: 'Coupons'
        },
        {
          Icon: AutomaticIcon,
          url: automaticDiscountGrid,
          title: 'Automatic discounts'
        }
      ]}
    />
  );
}

export const layout = {
  areaId: 'adminMenu',
  sortOrder: 50
};

export const query = `
  query Query {
    couponGrid: url(routeId:"couponGrid")
    automaticDiscountGrid: url(routeId:"automaticDiscountGrid")
  }
`;
