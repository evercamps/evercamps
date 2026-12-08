import ParticipantFieldInputs from '@components/common/ParticipantFieldInputs';
import { Form } from '@components/form/Form';
import React from 'react';
import { toast } from 'react-toastify';
import { _ } from '../../../../../lib/locale/translate/_.js';
import type { AskedParticipantField } from '../../../../../types/checkout';

// The customer's participants and their answers to the asked participant
// fields, editable on the account page (#225). Saved through
// updateMyParticipantFields. "Required" isn't enforced here (a parent may
// leave a field empty), only when registering.

interface ParticipantFieldAnswer extends AskedParticipantField {
  asked: boolean;
  value: string | null;
  notApplicable?: boolean;
}

interface Participant {
  uuid: string;
  firstName: string;
  lastName: string;
  saveFieldAnswersApi: string;
  fieldAnswers: ParticipantFieldAnswer[];
}

interface Props {
  customer?: { participants?: Participant[] } | null;
}

function ParticipantAnswersForm({ participant }: { participant: Participant }) {
  const fields = participant.fieldAnswers.filter((field) => field.asked);
  const [values, setValues] = React.useState<Record<string, string>>(() =>
    Object.fromEntries(
      fields.flatMap((field) => [
        [field.code, field.value ?? ''],
        ...(field.notApplicableCode ? [[field.notApplicableCode, field.notApplicable ? 'yes' : '']] : [])
      ])
    )
  );
  if (fields.length === 0) {
    return null;
  }
  return (
    <div className="mt-6">
      <h4 className="font-semibold mb-2">
        {participant.firstName} {participant.lastName}
      </h4>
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
    </div>
  );
}

export default function ParticipantAnswers({ customer }: Props) {
  const participants = (customer?.participants ?? []).filter((participant) =>
    participant.fieldAnswers.some((field) => field.asked)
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
        <ParticipantAnswersForm key={participant.uuid} participant={participant} />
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
          notApplicableCode
          asked
          value
          notApplicable
        }
      }
    }
  }
`;
