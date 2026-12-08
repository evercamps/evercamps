import React from 'react';
import { _ } from '@evercamps/evercamps/lib/locale/translate/_';
import { NationalNumberInput } from '../../../components/NationalNumberInput.js';

// Checkout (payment step, right above "Place Order"): the payer's national
// number for the fiscal attest, a checkout field of this plugin (GLOSSARY:
// Checkout field). Shown when the cart has a camp eligible for a fiscal
// attest; always optional (#247), with the description of why it is asked
// under the input. Posted (as digits) with the billing address form and saved by
// api/addCartAddress/[escapeHtml]savePayerNationalNumber[saveAddress].ts on
// the cart and on the logged-in customer.
//
// The full number exists only in the browser while it is typed (#249): a
// saved one (typed earlier in this checkout, or the customer's) comes masked,
// also after a reload, and is posted back as it is to keep it. Emptying the
// input removes it.

interface Props {
  cart?: {
    payerNationalNumber?: string | null;
    needsPayerNationalNumber?: boolean;
  } | null;
  customer?: { nationalNumber?: string | null } | null;
}

export default function PayerNationalNumber({ cart, customer }: Props) {
  if (!cart?.needsPayerNationalNumber) {
    return null;
  }

  return (
    <div className="payer-national-number mb-8">
      <h4 className="mb-4 mt-12">{_('Fiscal attest')}</h4>
      <NationalNumberInput
        name="payer_national_number"
        label={_('Your national number (rijksregisternummer)')}
        value={cart.payerNationalNumber || customer?.nationalNumber || ''}
      />
    </div>
  );
}

export const layout = {
  areaId: 'beforePlaceOrderButton',
  sortOrder: 5
};

export const query = `
  query Query {
    cart {
      payerNationalNumber
      needsPayerNationalNumber
    }
    customer: currentCustomer {
      nationalNumber
    }
  }
`;
