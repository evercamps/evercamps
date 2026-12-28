import Button from '@components/form/Button';
import React from 'react';

interface DisplayOrderButtonProps {
  productDisplayOrder: string;
}

// Opens the Display order page, where the storefront's products are dragged
// into place (ADR-0017).
export default function DisplayOrderButton({
  productDisplayOrder
}: DisplayOrderButtonProps) {
  return (
    <Button url={productDisplayOrder} title="Display order" variant="secondary" />
  );
}

export const layout = {
  areaId: 'pageHeadingRight',
  sortOrder: 5
};

export const query = `
  query Query {
    productDisplayOrder: url(routeId: "productDisplayOrder")
  }
`;
