import { Card } from '@components/admin/cms/Card';
import { useAlertContext } from '@components/modal/Alert';
import axios from 'axios';
import React from 'react';
import { toast } from 'react-toastify';

// Automatic discounts (ADR-0016). Placed orders keep their own copy, so
// deleting one never changes an order.

interface AutomaticDiscount {
  uuid: string;
  name: string;
  amount: number;
  status: boolean;
  combines: boolean;
  conditionSummary: string;
  editUrl: string;
  deleteApi: string;
}

interface AutomaticDiscountGridProps {
  automaticDiscounts: AutomaticDiscount[] | null;
}

const euro = (amount: number) =>
  new Intl.NumberFormat('nl-BE', { style: 'currency', currency: 'EUR' }).format(amount);

export default function AutomaticDiscountGrid({ automaticDiscounts }: AutomaticDiscountGridProps) {
  const { openAlert, closeAlert } = useAlertContext();
  const discounts = automaticDiscounts ?? [];

  const remove = async (discount: AutomaticDiscount) => {
    const response = await axios.delete(discount.deleteApi, { validateStatus: () => true });
    closeAlert();
    if (response.status !== 200) {
      toast.error(response.data?.error?.message ?? 'Could not delete the automatic discount');
      return;
    }
    window.location.reload();
  };

  const confirmRemove = (discount: AutomaticDiscount) =>
    openAlert({
      heading: `Delete ${discount.name}`,
      content: <div>Orders already placed keep their discount. This can&apos;t be undone.</div>,
      primaryAction: { title: 'Cancel', onAction: closeAlert, variant: 'primary' },
      secondaryAction: { title: 'Delete', onAction: () => remove(discount), variant: 'critical' }
    });

  return (
    <Card>
      <table className="listing sticky">
        <thead>
          <tr>
            <th>Name</th>
            <th>Amount</th>
            <th>Conditions</th>
            <th>Combines</th>
            <th>Status</th>
            <th aria-label="Actions" />
          </tr>
        </thead>
        <tbody>
          {discounts.map((discount) => (
            <tr key={discount.uuid}>
              <td>
                <a className="hover:underline font-semibold" href={discount.editUrl}>
                  {discount.name}
                </a>
              </td>
              <td>{euro(discount.amount)} per registration</td>
              <td>{discount.conditionSummary}</td>
              <td>{discount.combines ? 'Yes' : 'No'}</td>
              <td>{discount.status ? 'Enabled' : 'Disabled'}</td>
              <td className="text-right">
                <a
                  href="#"
                  className="text-critical hover:underline"
                  onClick={(e) => {
                    e.preventDefault();
                    confirmRemove(discount);
                  }}
                >
                  Delete
                </a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {discounts.length === 0 && (
        <div className="flex w-full justify-center">There is no automatic discount to display</div>
      )}
    </Card>
  );
}

export const layout = {
  areaId: 'content',
  sortOrder: 20
};

export const query = `
  query Query {
    automaticDiscounts {
      uuid
      name
      amount
      status
      combines
      conditionSummary
      editUrl
      deleteApi
    }
  }
`;
