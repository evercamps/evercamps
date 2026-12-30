import PageHeading from '@components/admin/cms/PageHeading';
import React from 'react';

interface HeadingProps {
  productGrid: string;
}

export default function Heading({ productGrid }: HeadingProps) {
  return <PageHeading backUrl={productGrid} heading="Display order" />;
}

export const layout = {
  areaId: 'content',
  sortOrder: 10
};

export const query = `
  query Query {
    productGrid: url(routeId: "productGrid")
  }
`;
