import PageHeading from '@components/admin/cms/PageHeading';
import React from 'react';

interface AutomaticDiscountPageHeadingProps {
  backUrl: string;
  automaticDiscount?: { name?: string } | null;
}

export default function AutomaticDiscountPageHeading({
  backUrl,
  automaticDiscount
}: AutomaticDiscountPageHeadingProps) {
  // `automaticDiscount` is null on the "New automatic discount" page.
  return (
    <PageHeading
      backUrl={backUrl}
      heading={
        automaticDiscount?.name
          ? `Editing ${automaticDiscount.name}`
          : 'Create a new automatic discount'
      }
    />
  );
}

export const layout = {
  areaId: 'content',
  sortOrder: 5
};

export const query = `
  query Query {
    automaticDiscount(id: getContextValue("automaticDiscountId", null)) {
      name
    }
    backUrl: url(routeId: "automaticDiscountGrid")
  }
`;
