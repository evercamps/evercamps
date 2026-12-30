import { Card } from '@components/admin/cms/Card';
import Button from '@components/form/Button';
import { Field } from '@components/form/Field';
import React from 'react';
import ParticipantFieldInputs from '@components/common/ParticipantFieldInputs';
import type { AskedParticipantField } from '../../../../../types/checkout';

interface BaseRegistration {
  firstName: string;
  lastName: string;
  extraData?: string;
}

interface Props<T extends BaseRegistration> {
  registration: T;
  setRegistration?: (registration: T) => void;
  loading?: boolean;
  onCancel: () => void;
  onSubmit: () => void;
  // The participant fields asked for the item's variant (#225), then the
  // registration fields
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
    <Card title="Enter Participant Details">
      <Card.Session>
        <label className="block mb-2 font-medium">First Name</label>
        <div className="mb-8">
          <Field
            id="first_name"
            name="first_name"
            value={registration.firstName}
            placeholder="Enter First Name"
            type="text"
            validationRules={['notEmpty']}
            onChange={(e: any) =>
              setRegistration?.({ ...registration, firstName: e?.target?.value ?? e })
            }
          />
        </div>

        <label className="block mb-2 font-medium">Last Name</label>
        <div className="mb-2">
          <Field
            id="last_name"
            name="last_name"
            value={registration.lastName}
            placeholder="Enter Last Name"
            type="text"
            validationRules={['notEmpty']}
            onChange={(e: any) =>
              setRegistration?.({ ...registration, lastName: e?.target?.value ?? e })
            }
          />
        </div>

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
          <Button title="Cancel" variant="secondary" onAction={onCancel} />
          <Button title="Save" variant="primary" isLoading={loading} onAction={onSubmit} />
        </div>
      </Card.Session>
    </Card>
  );
}
