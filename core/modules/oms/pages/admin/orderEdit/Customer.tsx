import { Card } from '@components/admin/cms/Card';
import { AddressSummary } from '@components/customer/address/AddressSummary';
import React from 'react';
import { _ } from '../../../../../lib/locale/translate/_.js';

interface Province {
  code: string;
  name: string;
}

interface Country {
  code: string;
  name: string;
}

interface Address {
  fullName: string;
  address1: string;
  address2?: string;
  city: string;
  postcode: string;
  telephone: string;
  province: Province;
  country: Country;
}

interface Order {
  customerFullName: string | null;
  customerName?: string | null;
  customerEmail: string;
  customerUrl?: string;
  shippingAddress?: Address | null;
  billingAddress?: Address | null;
}

interface CustomerProps {
  order: Order;
}

export default function Customer({
  order: {
    shippingAddress,
    billingAddress,
    customerFullName,
    customerName,
    customerEmail,
    customerUrl
  }
}: CustomerProps) {
  // The customer the order belongs to, by their current name (ADR-0007); the
  // name typed at this checkout is shown too when it is different
  const linkText = customerName || customerFullName || billingAddress?.fullName || customerEmail;
  const same = (a?: string | null, b?: string | null) =>
    (a ?? '').trim().toLowerCase().replace(/\s+/g, ' ') ===
    (b ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  const orderNameDiffers = !!customerName && !!customerFullName && !same(customerName, customerFullName);
  return (
    <Card title="Customer">
      <Card.Session>
        {customerUrl && (
          <a
            href={customerUrl}
            className="text-interactive hover:underline block"
          >
            {linkText}
          </a>
        )}

        {customerUrl && orderNameDiffers && (
          <div className="border-2 border-warning rounded p-2 mt-2">
            Name on this order: {customerFullName}
          </div>
        )}

        {/* Orders from before every order had a customer (ADR-0007) */}
        {!customerUrl && <span>{customerEmail} (no customer)</span>}
      </Card.Session>

      <Card.Session title="Contact information">
        <div>
          <a href="#" className="text-interactive hover:underline">
            {customerEmail}
          </a>
        </div>

        <div>
          <span>
            {shippingAddress?.telephone ||
              billingAddress?.telephone ||
              _('No phone provided')}
          </span>
        </div>
      </Card.Session>

      <Card.Session title="Shipping Address">
        {shippingAddress ? (
          <AddressSummary address={shippingAddress} />
        ) : (
          <span className="italic text-textSubdued">
            {_('No shipping address provided')}
          </span>
        )}
      </Card.Session>

      <Card.Session title="Billing address">
        {billingAddress ? (
          <AddressSummary address={billingAddress} />
        ) : (
          // Imported (WooCommerce) orders can have no billing address.
          <span className="italic text-textSubdued">
            {_('No billing address provided')}
          </span>
        )}
      </Card.Session>
    </Card>
  );
}

export const layout = {
  areaId: 'rightSide',
  sortOrder: 15
};

export const query = `
  query Query {
    order(uuid: getContextValue("orderId")) {
      customerFullName
      customerName
      customerEmail
      customerUrl
      shippingAddress {
        fullName
        city
        address1
        address2
        postcode
        telephone
        province {
          code
          name
        }
        country {
          code
          name
        }
      }
      billingAddress {
        fullName
        city
        address1
        address2
        postcode
        telephone
        province {
          code
          name
        }
        country {
          code
          name
        }
      }
    }
  }
`;