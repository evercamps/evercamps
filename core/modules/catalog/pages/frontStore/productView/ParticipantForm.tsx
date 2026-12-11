import React, { useState } from 'react';
import { Card } from '@components/admin/cms/Card';
import Button from '@components/form/Button';
import { Field } from '@components/form/Field';
import { _ } from '../../../../../lib/locale/translate/_.js';
import ParticipantFieldInputs from '@components/common/ParticipantFieldInputs';
import type { AskedParticipantField } from '../../../../../types/checkout';

// Who is registered (#244, ADR-0014). A logged-in customer with participants
// picks one of them or "New participant". A saved participant is posted by
// its uuid: the server takes the name from it, so no name fields are shown,
// and its stored answers are filled in (a hidden one, the national number,
// as shown). Everyone else types the name.

export interface SavedParticipant {
  uuid: string;
  firstName: string;
  lastName: string;
  fieldAnswers?: { code: string; value: string | null }[];
}

interface Customer {
  participants?: SavedParticipant[];
}

interface Props {
  firstName: string;
  setFirstName: (value: string) => void;
  lastName: string;
  setLastName: (value: string) => void;
  loading: boolean;
  onCancel: () => void;
  onSubmit: () => void;
  customer?: Customer | null;
  loginUrl: string;
  registerUrl: string;
  // The participant fields asked for the chosen variant (#225)
  fields?: AskedParticipantField[];
}

const NEW_PARTICIPANT = 'new';

function storedAnswers(participant: SavedParticipant): Record<string, string> {
  return Object.fromEntries(
    (participant.fieldAnswers ?? [])
      .filter((answer) => answer.value !== null && answer.value !== '')
      .map((answer) => [answer.code, answer.value as string])
  );
}

export default function ParticipantForm({
  firstName,
  setFirstName,
  lastName,
  setLastName,
  loading,
  onCancel,
  onSubmit,
  customer,
  loginUrl,
  registerUrl,
  fields = []
}: Props) {
  const participants = customer?.participants ?? [];
  const canPick = participants.length > 0;
  // '' (nothing chosen yet), a participant's uuid, or NEW_PARTICIPANT
  const [choice, setChoice] = useState('');
  const [extraValues, setExtraValues] = useState<Record<string, string>>({});
  const saved = participants.find((participant) => participant.uuid === choice) ?? null;
  const showNames = !canPick || choice === NEW_PARTICIPANT;
  const showFields = !canPick || choice !== '';

  const choose = (value: string) => {
    setChoice(value);
    const participant = participants.find((p) => p.uuid === value);
    setExtraValues(participant ? storedAnswers(participant) : {});
    setFirstName('');
    setLastName('');
  };

  return (
    <Card title={_('Enter participant details')}>
      <Card.Session>
        {!customer && (
          <div className="mb-4">
            <span>{_('Want to check out faster?')}</span>{' '}
            <a
              className="text-interactive hover:underline"
              href={`${loginUrl}?redirect=${encodeURIComponent(window.location.href)}`}
            >
              {_('Login')}
            </a>
            {' '}{_('or')}{' '}
            <a
              className="text-interactive hover:underline"
              href={`${registerUrl}?redirect=${encodeURIComponent(window.location.href)}`}
            >
              {_('Register')}
            </a>
          </div>
        )}
        {canPick && (
          <div className="mb-4">
            <Field
              id="participant_choice"
              name="participant_choice"
              type="select"
              label={_('Who are you registering?')}
              value={choice}
              placeholder={_('Choose a participant')}
              disableDefaultOption={false}
              validationRules={['notEmpty']}
              options={[
                ...participants.map((p) => ({ text: `${p.firstName} ${p.lastName}`, value: p.uuid })),
                { text: _('New participant'), value: NEW_PARTICIPANT }
              ]}
              onChange={(newValue: unknown) => {
                const value =
                  newValue && typeof newValue === 'object' && 'target' in (newValue as any)
                    ? String((newValue as any).target?.value ?? '')
                    : String(newValue ?? '');
                choose(value);
              }}
            />
          </div>
        )}
        {saved && <input type="hidden" name="participant_uuid" value={saved.uuid} />}
        {showNames && (
          <>
            <div className="mb-8">
              <Field
                id="first_name"
                name="first_name"
                label={_('First name')}
                value={firstName}
                placeholder={_('Enter first name')}
                type="text"
                validationRules={['notEmpty']}
                onChange={(e: any) => setFirstName(e?.target?.value ?? e)}
              />
            </div>
            <div className="mb-2">
              <Field
                id="last_name"
                name="last_name"
                label={_('Last name')}
                value={lastName}
                placeholder={_('Enter last name')}
                type="text"
                validationRules={['notEmpty']}
                onChange={(e: any) => setLastName(e?.target?.value ?? e)}
              />
            </div>
          </>
        )}
        {showFields && (
          <div className="mt-6">
            <ParticipantFieldInputs
              // A new set of inputs per participant, so each starts from
              // that participant's answers
              key={choice}
              fields={fields}
              values={extraValues}
              screen="productPage"
              onChange={(code, value) => setExtraValues((prev) => ({ ...prev, [code]: value }))}
            />
          </div>
        )}
      </Card.Session>
      <Card.Session>
        <div className="flex justify-between gap-8">
          <Button title={_('Cancel')} variant="secondary" onAction={onCancel} />
          <Button title={_('Add to cart')} variant="primary" isLoading={loading} onAction={onSubmit} />
        </div>
      </Card.Session>
    </Card>
  );
}
