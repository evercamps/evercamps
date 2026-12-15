import Button from '@components/form/Button';
import React from 'react';

interface NewAutomaticDiscountButtonProps {
  newUrl: string;
}

export default function NewAutomaticDiscountButton({ newUrl }: NewAutomaticDiscountButtonProps) {
  return <Button url={newUrl} title="New automatic discount" />;
}

export const layout = {
  areaId: 'pageHeadingRight',
  sortOrder: 10
};

export const query = `
  query Query {
    newUrl: url(routeId: "automaticDiscountNew")
  }
`;
