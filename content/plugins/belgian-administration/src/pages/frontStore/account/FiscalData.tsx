import React from 'react';
import { toast } from 'react-toastify';
import { _ } from '@evercamps/evercamps/lib/locale/translate/_';
import { NationalNumberInput, isMaskedNationalNumber } from '../../../components/NationalNumberInput.js';
import { hideNationalNumber, isValidNationalNumber } from '../../../lib/nationalNumber.js';

// "Fiscal data" on the customer account page: the customer's own national
// number, as payer of the fiscal attest (281.86). Registrations from before
// it was asked at checkout (or imported ones) are often missing it. The
// children's national numbers are their participant field, edited with the
// other participant answers on the same page (core ParticipantAnswers, #226).
// The saved number only comes masked (#249): sent back as it is it stays,
// typing replaces it, emptying the input removes it.

interface Props {
  customer?: {
    nationalNumber?: string | null;
    saveFiscalDataApi: string;
  } | null;
}

export default function FiscalData({ customer }: Props) {
  // The saved number comes masked and is posted back as it is to keep it
  const [own, setOwn] = React.useState(customer?.nationalNumber ?? '');
  const [saving, setSaving] = React.useState(false);

  if (!customer) {
    return null;
  }

  const save = async () => {
    if (own !== '' && !isMaskedNationalNumber(own) && !isValidNationalNumber(own)) {
      toast.error(_('Please check the national number'));
      return;
    }
    setSaving(true);
    try {
      const response = await fetch(customer.saveFiscalDataApi, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ nationalNumber: own })
      });
      const json = await response.json();
      if (json.error) {
        toast.error(json.error.message);
      } else {
        setOwn(isMaskedNationalNumber(own) ? own : hideNationalNumber(own));
        toast.success(_('Fiscal data saved'));
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fiscal-data mt-12">
      <div className="border-b mb-4 border-textSubdued">
        <h3>{_('Fiscal data')}</h3>
      </div>
      <NationalNumberInput label={_('Your national number')} value={own} onChange={setOwn} />
      <button type="button" className="button primary mt-4" disabled={saving} onClick={save}>
        {saving ? _('Saving…') : _('Save')}
      </button>
    </div>
  );
}

export const layout = {
  areaId: 'accountPageInfo',
  sortOrder: 30
};

export const query = `
  query Query {
    customer: currentCustomer {
      nationalNumber
      saveFiscalDataApi
    }
  }
`;
