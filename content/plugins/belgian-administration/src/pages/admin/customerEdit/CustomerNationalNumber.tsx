import { Card } from '@components/admin/cms/Card';
import React from 'react';
import { toast } from 'react-toastify';
import { _ } from '@evercamps/evercamps/lib/locale/translate/_';
import { NationalNumberInput } from '../../../components/NationalNumberInput.js';
import { formatNationalNumber, isValidNationalNumber, normaliseNationalNumber } from '../../../lib/nationalNumber.js';

// Admin customer page: the customer's national number (payer of fiscal
// attests), shown in the core "customerEditInformation" area under Email,
// with inline editing in the shared national number input.

interface Props {
  customer?: { uuid: string; nationalNumber?: string | null } | null;
  saveApi: string;
}

export default function CustomerNationalNumber({ customer, saveApi }: Props) {
  const [saved, setSaved] = React.useState(customer?.nationalNumber ?? null);
  const [editing, setEditing] = React.useState(false);
  const [value, setValue] = React.useState(normaliseNationalNumber(customer?.nationalNumber));
  const [saving, setSaving] = React.useState(false);

  if (!customer) {
    return null;
  }
  const invalid = value !== '' && !isValidNationalNumber(value);

  const save = async () => {
    setSaving(true);
    try {
      const response = await fetch(saveApi, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ customerUuid: customer.uuid, nationalNumber: value })
      });
      const json = await response.json();
      if (json.error) {
        toast.error(json.error.message);
        return;
      }
      setSaved(json.data.nationalNumber);
      setValue(normaliseNationalNumber(json.data.nationalNumber));
      setEditing(false);
      toast.success(_('National number saved'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card.Session title={_('National number')}>
      {!editing && (
        <div className="flex justify-between gap-4">
          <span>
            {saved ? formatNationalNumber(saved) : <span className="text-textSubdued">{_('Not filled in')}</span>}
          </span>
          <a
            href="#"
            className="text-interactive hover:underline"
            onClick={(e) => {
              e.preventDefault();
              setEditing(true);
            }}
          >
            {_('Edit')}
          </a>
        </div>
      )}
      {editing && (
        <div>
          <NationalNumberInput value={value} onChange={setValue} />
          <div className="flex gap-4 mt-2">
            <button type="button" className="button primary" disabled={saving || invalid} onClick={save}>
              {saving ? _('Saving…') : _('Save')}
            </button>
            <a
              href="#"
              onClick={(e) => {
                e.preventDefault();
                setValue(normaliseNationalNumber(saved));
                setEditing(false);
              }}
            >
              {_('Cancel')}
            </a>
          </div>
        </div>
      )}
    </Card.Session>
  );
}

export const layout = {
  areaId: 'customerEditInformation',
  sortOrder: 17
};

export const query = `
  query Query {
    customer(id: getContextValue("customerUuid", null)) {
      uuid
      nationalNumber
    }
    saveApi: url(routeId: "saveCustomerNationalNumber")
  }
`;
