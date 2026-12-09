import { Card } from '@components/admin/cms/Card';
import SettingMenu from '@components/admin/setting/SettingMenu';
import { Field } from '@components/form/Field';
import { Checkbox } from '@components/form/fields/Checkbox';
import { Toggle } from '@components/form/fields/Toggle';
import { Form } from '@components/form/Form';
import { validator } from '@components/form/validator';
import React from 'react';
import { toast } from 'react-toastify';
import { isValidCompanyNumber, normalizeCompanyNumber } from '../../../lib/companyNumber.js';

// Settings for fiscal attests (281.86): organiser, recognising body (every
// camp is recognised by the municipality), signatory, Belcotax sender contact
// and the daily ceiling per income year. Saved through core's saveSetting API.

interface MaxDailyRate {
  year: number;
  amount: number;
}

interface FiscalAttestSettingsData {
  companyNumber?: string | null;
  legalName?: string | null;
  address?: string | null;
  postcode?: string | null;
  city?: string | null;
  authorityType: string;
  authorityName?: string | null;
  authorityReference?: string | null;
  authorityCompanyNumber?: string | null;
  authorityAddress?: string | null;
  authorityPostcode?: string | null;
  authorityCity?: string | null;
  signatoryName?: string | null;
  signatoryFunction?: string | null;
  senderContactName?: string | null;
  senderContactEmail?: string | null;
  senderContactPhone?: string | null;
  maxDailyRates: MaxDailyRate[];
  askPayerNationalNumber: boolean;
  authorityTypes: { value: string; label: string }[];
}

interface FiscalDataAdmin {
  uuid: string;
  fullName: string | null;
  email: string | null;
  active: boolean;
}

interface FiscalDataAccess {
  hasFiscalData: boolean;
  mayChangeList: boolean;
  listEmpty: boolean;
  members: FiscalDataAdmin[];
  admins: FiscalDataAdmin[];
}

interface Props {
  saveSettingApi: string;
  fiscalAttestSettings: FiscalAttestSettingsData;
  fiscalDataAccess: FiscalDataAccess;
  fiscalDataSettingName: string;
}

const adminName = (a: FiscalDataAdmin) =>
  `${a.fullName || a.email}${a.fullName && a.email ? ` (${a.email})` : ''}${a.active ? '' : ' – inactive'}`;

// Who has Fiscal data (#250): may export the Belcotax XML, download attest
// PDFs, create corrections and read the audit log. Saved on its own, and
// only by the admin users who have it (anyone while nobody does); everyone
// else sees who to ask.
function FiscalDataList({
  access,
  saveSettingApi,
  settingName
}: {
  access: FiscalDataAccess;
  saveSettingApi: string;
  settingName: string;
}) {
  const [selected, setSelected] = React.useState<string[]>(access.members.map((m) => m.uuid));
  const [saving, setSaving] = React.useState(false);
  // inactive members stay listed, so they can be removed
  const choices = access.admins.filter((a) => a.active || selected.includes(a.uuid));

  const save = async () => {
    setSaving(true);
    try {
      const response = await fetch(saveSettingApi, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ [settingName]: selected })
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok || json.error) {
        throw new Error(json.error?.message || 'Something went wrong');
      }
      toast.success('Fiscal data saved');
      window.location.reload();
    } catch (e) {
      toast.error((e as Error).message);
      setSaving(false);
    }
  };

  return (
    <Card title="Fiscal data">
      <Card.Session>
        <div className="text-textSubdued mb-4">
          Only these admin users can export the Belcotax XML, download attest PDFs, create corrections and read
          the audit log. Every change is written to the audit log.
        </div>
        {!access.mayChangeList && (
          <>
            <ul className="mb-2">
              {access.members.map((m) => (
                <li key={m.uuid}>{adminName(m)}</li>
              ))}
            </ul>
            <div className="text-textSubdued">Ask one of them to give you Fiscal data.</div>
          </>
        )}
        {access.mayChangeList && (
          <>
            {access.listEmpty && (
              <div className="mb-4">Nobody has Fiscal data yet: any admin user can add the first person.</div>
            )}
            {choices.map((a) => (
              <Checkbox
                key={a.uuid}
                id={`fiscalData-${a.uuid}`}
                label={adminName(a)}
                isChecked={selected.includes(a.uuid)}
                onChange={(e) =>
                  setSelected(
                    e.target.checked ? [...selected, a.uuid] : selected.filter((uuid) => uuid !== a.uuid)
                  )
                }
              />
            ))}
            <button type="button" className="button primary mt-4" disabled={saving} onClick={save}>
              Save Fiscal data
            </button>
          </>
        )}
      </Card.Session>
    </Card>
  );
}

// Removing every ceiling row posts no fiscalAttestMaxDailyRates field at all;
// send an empty list then, so the saved value is cleared too. The company
// number is stored digits-only.
function dataFilter(data: any) {
  return {
    ...data,
    fiscalAttestCompanyNumber: normalizeCompanyNumber(data.fiscalAttestCompanyNumber),
    fiscalAttestAuthorityCompanyNumber: normalizeCompanyNumber(data.fiscalAttestAuthorityCompanyNumber),
    fiscalAttestMaxDailyRates: (data.fiscalAttestMaxDailyRates || [])
      .filter((row: any) => row && row.year !== '' && row.amount !== '')
      .map((row: any) => ({ year: parseInt(row.year, 10), amount: parseFloat(row.amount) }))
  };
}

function MaxDailyRates({ initial }: { initial: MaxDailyRate[] }) {
  const [rows, setRows] = React.useState<{ key: number; year: string; amount: string }[]>(
    initial.map((row, index) => ({ key: index, year: String(row.year), amount: String(row.amount) }))
  );

  return (
    <div>
      {rows.map((row, index) => (
        <div key={row.key} className="flex gap-4 items-end mb-2">
          <div className="w-1/3">
            <Field
              type="text"
              name={`fiscalAttestMaxDailyRates[${index}][year]`}
              label={index === 0 ? 'Income year' : undefined}
              value={row.year}
              validationRules={['notEmpty', 'number']}
              placeholder="2026"
            />
          </div>
          <div className="w-1/3">
            <Field
              type="text"
              name={`fiscalAttestMaxDailyRates[${index}][amount]`}
              label={index === 0 ? 'Max. per day (€)' : undefined}
              value={row.amount}
              validationRules={['notEmpty', 'number']}
              placeholder="16.90"
            />
          </div>
          <a
            href="#"
            className="text-critical hover:underline mb-3"
            onClick={(e) => {
              e.preventDefault();
              setRows(rows.filter((r) => r.key !== row.key));
            }}
          >
            Remove
          </a>
        </div>
      ))}
      <a
        href="#"
        className="text-interactive hover:underline"
        onClick={(e) => {
          e.preventDefault();
          setRows([...rows, { key: Date.now(), year: String(new Date().getFullYear()), amount: '' }]);
        }}
      >
        Add year
      </a>
    </div>
  );
}

export default function FiscalAttestSettings({
  saveSettingApi,
  fiscalAttestSettings: s,
  fiscalDataAccess,
  fiscalDataSettingName
}: Props) {
  React.useEffect(() => {
    validator.addRule(
      'companyNumber',
      (value: unknown) => !value || isValidCompanyNumber(value),
      'This is not a valid Belgian company number (KBO)'
    );
  }, []);

  return (
    <div className="main-content-inner">
      <div className="grid grid-cols-6 gap-x-8 grid-flow-row">
        <div className="col-span-2">
          <SettingMenu />
        </div>
        <div className="col-span-4">
          <Form
            method="POST"
            id="fiscalAttestSettings"
            action={saveSettingApi}
            dataFilter={dataFilter}
            onSuccess={(response: any) => {
              if (!response.error) {
                toast.success('Setting saved');
              } else {
                toast.error(response.error.message);
              }
            }}
          >
            <Card>
              <Card.Session title="Organiser">
                <Field
                  type="text"
                  name="fiscalAttestCompanyNumber"
                  label="Company number (KBO)"
                  placeholder="0123.456.749"
                  value={s.companyNumber ?? ''}
                  validationRules={['companyNumber']}
                />
                <Field
                  type="text"
                  name="fiscalAttestLegalName"
                  label="Legal name"
                  value={s.legalName ?? ''}
                  instruction="Defaults to the store name."
                />
                <Field type="text" name="fiscalAttestAddress" label="Address" value={s.address ?? ''} />
                <div className="grid grid-cols-2 gap-4">
                  <Field type="text" name="fiscalAttestPostcode" label="Postcode" value={s.postcode ?? ''} />
                  <Field type="text" name="fiscalAttestCity" label="City" value={s.city ?? ''} />
                </div>
              </Card.Session>

              <Card.Session title="Recognition">
                <Field
                  type="select"
                  name="fiscalAttestAuthorityType"
                  label="Recognised by"
                  value={s.authorityType}
                  options={s.authorityTypes.map((t) => ({ value: t.value, text: t.label }))}
                  disableDefaultOption
                />
                <Field
                  type="text"
                  name="fiscalAttestAuthorityName"
                  label="Name of the recognising body"
                  placeholder="Gemeente ..."
                  value={s.authorityName ?? ''}
                />
                <Field
                  type="text"
                  name="fiscalAttestAuthorityReference"
                  label="Recognition reference (optional)"
                  value={s.authorityReference ?? ''}
                />
                <Field
                  type="text"
                  name="fiscalAttestAuthorityCompanyNumber"
                  label="Company number (KBO) of the recognising body"
                  placeholder="0207.xxx.xxx"
                  value={s.authorityCompanyNumber ?? ''}
                  validationRules={['companyNumber']}
                  instruction="E.g. the municipality's company number. Needed on the Belcotax fiche."
                />
                <Field
                  type="text"
                  name="fiscalAttestAuthorityAddress"
                  label="Address of the recognising body"
                  value={s.authorityAddress ?? ''}
                />
                <div className="grid grid-cols-2 gap-4">
                  <Field
                    type="text"
                    name="fiscalAttestAuthorityPostcode"
                    label="Postcode"
                    value={s.authorityPostcode ?? ''}
                  />
                  <Field type="text" name="fiscalAttestAuthorityCity" label="City" value={s.authorityCity ?? ''} />
                </div>
              </Card.Session>

              <Card.Session title="Checkout">
                <Toggle
                  name="fiscalAttestAskPayerNationalNumber"
                  label="Ask the payer's national number at checkout"
                  value={s.askPayerNationalNumber ? 1 : 0}
                  instruction="When off, the payer's national number is only taken from the 'Rijksregisternummer ouder' participant field (Camp settings) or from the customer's account. Attests without one show a warning."
                />
              </Card.Session>

              <Card.Session title="Signatory (printed on the attest)">
                <div className="grid grid-cols-2 gap-4">
                  <Field type="text" name="fiscalAttestSignatoryName" label="Name" value={s.signatoryName ?? ''} />
                  <Field
                    type="text"
                    name="fiscalAttestSignatoryFunction"
                    label="Function"
                    value={s.signatoryFunction ?? ''}
                  />
                </div>
              </Card.Session>

              <Card.Session title="Belcotax sender contact">
                <Field
                  type="text"
                  name="fiscalAttestSenderContactName"
                  label="Contact name"
                  value={s.senderContactName ?? ''}
                  instruction="Written into the Belcotax XML; doesn't have to be the person who uploads it."
                />
                <div className="grid grid-cols-2 gap-4">
                  <Field
                    type="text"
                    name="fiscalAttestSenderContactEmail"
                    label="Email"
                    value={s.senderContactEmail ?? ''}
                    validationRules={['email']}
                  />
                  <Field
                    type="text"
                    name="fiscalAttestSenderContactPhone"
                    label="Phone"
                    value={s.senderContactPhone ?? ''}
                  />
                </div>
              </Card.Session>

              <Card.Session title="Maximum deductible amount per day">
                <div className="text-textSubdued mb-4">
                  Indexed every year by the FOD Financiën. Only shown as information in the
                  attest preview; the attest itself states the amount actually paid.
                </div>
                <MaxDailyRates initial={s.maxDailyRates ?? []} />
              </Card.Session>
            </Card>
          </Form>
          <div className="mt-6">
            <FiscalDataList
              access={fiscalDataAccess}
              saveSettingApi={saveSettingApi}
              settingName={fiscalDataSettingName}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

export const layout = {
  areaId: 'content',
  sortOrder: 10
};

export const query = `
  query Query {
    saveSettingApi: url(routeId: "saveSetting")
    fiscalDataSettingName
    fiscalDataAccess {
      hasFiscalData
      mayChangeList
      listEmpty
      members {
        uuid
        fullName
        email
        active
      }
      admins {
        uuid
        fullName
        email
        active
      }
    }
    fiscalAttestSettings {
      companyNumber
      legalName
      address
      postcode
      city
      authorityType
      authorityName
      authorityReference
      authorityCompanyNumber
      authorityAddress
      authorityPostcode
      authorityCity
      signatoryName
      signatoryFunction
      senderContactName
      senderContactEmail
      senderContactPhone
      maxDailyRates {
        year
        amount
      }
      askPayerNationalNumber
      authorityTypes {
        value
        label
      }
    }
  }
`;
