import ParticipantFieldInputs, { participantFieldAnswerLines } from '@components/common/ParticipantFieldInputs';
import { Form } from '@components/form/Form';
import React from 'react';
import { toast } from 'react-toastify';
import { _ } from '../../../../../lib/locale/translate/_.js';
import type { AskedParticipantField } from '../../../../../types/checkout';

// The customer's participants and their answers to the asked participant
// fields, editable on the account page (#225). Saved through
// updateMyParticipantFields. "Required" isn't enforced here (a parent may
// leave a field empty), only when registering.
// Below them, read-only: what was answered to the registration fields for each
// registration. Later changes go through the organiser.

interface ParticipantFieldAnswer extends AskedParticipantField {
  asked: boolean;
  value: string | null;
}

interface Registration {
  registrationId: number;
  name: string | null;
  variantLabel: string | null;
  fieldAnswers: ParticipantFieldAnswer[];
}

interface Participant {
  uuid: string;
  firstName: string;
  lastName: string;
  saveFieldAnswersApi: string;
  fieldAnswers: ParticipantFieldAnswer[];
  registrations?: { items?: Registration[] } | null;
}

interface Props {
  customer?: { participants?: Participant[] } | null;
}

function answerLines(registration: Registration) {
  return participantFieldAnswerLines(
    registration.fieldAnswers,
    Object.fromEntries(registration.fieldAnswers.map((field) => [field.code, field.value]))
  );
}

function answeredRegistrations(participant: Participant): Registration[] {
  return (participant.registrations?.items ?? []).filter((registration) => answerLines(registration).length > 0);
}

function RegistrationAnswers({ participant }: { participant: Participant }) {
  return (
    <>
      {answeredRegistrations(participant).map((registration) => (
        <div key={registration.registrationId} className="mt-4">
          <div className="font-semibold">
            {[registration.name, registration.variantLabel].filter(Boolean).join(' – ')}
          </div>
          {answerLines(registration).map((line) => (
            <div key={line.code} className="whitespace-pre-line">
              {line.label}: {line.text}
            </div>
          ))}
        </div>
      ))}
    </>
  );
}

function ParticipantAnswersForm({ participant }: { participant: Participant }) {
  const fields = participant.fieldAnswers.filter((field) => field.asked);
  const [values, setValues] = React.useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map((field) => [field.code, field.value ?? '']))
  );
  if (fields.length === 0) {
    return null;
  }
  return (
    <Form
      id={`participantAnswers-${participant.uuid}`}
      action={participant.saveFieldAnswersApi}
      method="POST"
      isJSON
      btnText={_('Save')}
      onSuccess={(response: any) => {
        if (response?.error) {
          toast.error(response.error.message);
        } else {
          toast.success(_('Saved'));
        }
      }}
    >
      <ParticipantFieldInputs
        fields={fields}
        values={values}
        screen="account"
        enforceRequired={false}
        onChange={(code, value) => setValues((previous) => ({ ...previous, [code]: value }))}
      />
    </Form>
  );
}

export default function ParticipantAnswers({ customer }: Props) {
  const participants = (customer?.participants ?? []).filter(
    (participant) =>
      participant.fieldAnswers.some((field) => field.asked) || answeredRegistrations(participant).length > 0
  );
  if (participants.length === 0) {
    return null;
  }
  return (
    <div className="participant-answers mt-12">
      <div className="border-b mb-4 border-textSubdued">
        <h3>{_('Participants')}</h3>
      </div>
      {participants.map((participant) => (
        <div key={participant.uuid} className="mt-6">
          <h4 className="font-semibold mb-2">
            {participant.firstName} {participant.lastName}
          </h4>
          <ParticipantAnswersForm participant={participant} />
          <RegistrationAnswers participant={participant} />
        </div>
      ))}
    </div>
  );
}

export const layout = {
  areaId: 'accountPageInfo',
  sortOrder: 20
};

export const query = `
  query Query {
    customer: currentCustomer {
      participants {
        uuid
        firstName
        lastName
        saveFieldAnswersApi
        fieldAnswers {
          code
          label
          type
          options
          placeholder
          required
          drawnByPlugin
          asked
          value
        }
        registrations(filters: [{ key: "limit", operation: eq, value: "100" }]) {
          items {
            registrationId
            name
            variantLabel
            fieldAnswers {
              code
              label
              type
              options
              placeholder
              required
              drawnByPlugin
              asked
              value
            }
          }
        }
      }
    }
  }
`;
