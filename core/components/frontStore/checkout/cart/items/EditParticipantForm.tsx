import { Card } from '@components/admin/cms/Card';
import Button from '@components/form/Button';
import { Field } from '@components/form/Field';
import React from 'react';
import ParticipantFieldInputs from '@components/common/ParticipantFieldInputs';
import { _ } from '../../../../../lib/locale/translate/_.js';
import type { AskedParticipantField } from '../../../../../types/checkout';

interface BaseRegistration {
  firstName: string;
  lastName: string;
  extraData?: string;
  // One of the customer's own participants (#244): its name can't change
  savedParticipant?: boolean;
}

interface Props<T extends BaseRegistration> {
  registration: T;
  setRegistration?: (registration: T) => void;
  loading?: boolean;
  onCancel: () => void;
  onSubmit: () => void;
  // The participant fields asked for the item's variant (#225)
  fields?: AskedParticipantField[];
}

export default function EditParticipantForm<T extends BaseRegistration>({
  registration,
  setRegistration,
  loading,
  onCancel,
  onSubmit,
  fields = []
}: Props<T>) {
  const parsedExtraData = (): Record<string, string> => {
    try {
      return registration.extraData ? JSON.parse(registration.extraData) : {};
    } catch {
      return {};
    }
  };

  return (
    <Card title={_('Enter participant details')}>
      <Card.Session>
        {registration.savedParticipant ? (
          <div className="mb-2 font-medium">
            {registration.firstName} {registration.lastName}
          </div>
        ) : (
          <>
            <div className="mb-8">
              <Field
                id="first_name"
                name="first_name"
                label={_('First name')}
                value={registration.firstName}
                placeholder={_('Enter first name')}
                type="text"
                validationRules={['notEmpty']}
                onChange={(e: any) =>
                  setRegistration?.({ ...registration, firstName: e?.target?.value ?? e })
                }
              />
            </div>
            <div className="mb-2">
              <Field
                id="last_name"
                name="last_name"
                label={_('Last name')}
                value={registration.lastName}
                placeholder={_('Enter last name')}
                type="text"
                validationRules={['notEmpty']}
                onChange={(e: any) =>
                  setRegistration?.({ ...registration, lastName: e?.target?.value ?? e })
                }
              />
            </div>
          </>
        )}

        <div className="mt-6">
          <ParticipantFieldInputs
            fields={fields}
            values={parsedExtraData()}
            screen="cartEdit"
            onChange={(code, value) => {
              const updated = { ...parsedExtraData(), [code]: value };
              setRegistration?.({ ...registration, extraData: JSON.stringify(updated) });
            }}
          />
        </div>
      </Card.Session>

      <Card.Session>
        <div className="flex justify-between gap-8">
          <Button title={_('Cancel')} variant="secondary" onAction={onCancel} />
          <Button title={_('Save')} variant="primary" isLoading={loading} onAction={onSubmit} />
        </div>
      </Card.Session>
    </Card>
  );
}
