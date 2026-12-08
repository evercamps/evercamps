import React from 'react';
import { _ } from '@evercamps/evercamps/lib/locale/translate/_';
import { NationalNumberInput } from '../../../components/NationalNumberInput.js';

// Checkout (payment step, right above "Place Order"): the payer's national
// number for the fiscal attest, a checkout field of this plugin (GLOSSARY:
// Checkout field). Shown when the cart has a camp eligible for a fiscal
// attest; required unless "not a Belgian national" is ticked. Posted (as
// digits) with the billing address form and saved by
// api/addCartAddress/[escapeHtml]savePayerNationalNumber[saveAddress].ts on
// the cart and on the logged-in customer.

interface Props {
  cart?: {
    payerNationalNumber?: string | null;
    payerNationalNumberNotApplicable?: boolean | null;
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
      <p className="text-sm text-textSubdued mb-4">
        {_('Your national number is needed for the fiscal attest for childcare costs.')}
      </p>
      <NationalNumberInput
        name="payer_national_number"
        label={_('Your national number (rijksregisternummer)')}
        value={cart.payerNationalNumber || customer?.nationalNumber || ''}
        required
        notApplicable={{
          name: 'payer_national_number_not_applicable',
          label: _('I am not a Belgian national'),
          checked: !!cart.payerNationalNumberNotApplicable
        }}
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
      payerNationalNumberNotApplicable
      needsPayerNationalNumber
    }
    customer: currentCustomer {
      nationalNumber
    }
  }
`;
