import { Card } from '@components/admin/cms/Card';
import { Field } from '@components/form/Field';
import { ParticipantFieldInput } from '@components/common/ParticipantFieldInputs';
import { get } from '../../../../../lib/util/get.js';
import Area from '@components/Area';
import React from 'react';
import type { AskedParticipantField } from '../../../../../types/checkout';

interface ParticipantFieldAnswer extends AskedParticipantField {
  asked: boolean;
  value: string | null;
  notApplicable?: boolean;
}

interface Participant {
  firstName: string;
  lastName: string;
  // Every asked participant field plus every field with a stored answer (#225)
  fieldAnswers?: ParticipantFieldAnswer[];
  [key: string]: any;
}

interface Props {
  participant?: Participant | null;
  // The asked participant fields, for a new participant
  participantFieldsToAsk?: AskedParticipantField[];
}

export default function General({ participant, participantFieldsToAsk = [] }: Props) {
  // Participant fields (#225, ADR-0009): every asked field, plus any field
  // that still has an answer, rendered once by core in Camp settings order.
  // "Required" isn't enforced for the organiser.
  const participantFields: ParticipantFieldAnswer[] = participant
    ? participant.fieldAnswers ?? []
    : participantFieldsToAsk.map((field) => ({ ...field, asked: true, value: null, notApplicable: false }));
  // The stored answers, for a plugin's input that compares with another
  // field (e.g. the national number with the birth date)
  const storedValues = Object.fromEntries(participantFields.map((field) => [field.code, field.value]));

  const fields = [
    {
      component: { default: Field },
      props: {
        id: 'firstName',
        name: 'first_name',
        label: 'First Name',
        validationRules: ['notEmpty'],
        type: 'text'
      },
      sortOrder: 10,
      id: 'firstName'
    },
    {
      component: { default: Field },
      props: {
        id: 'lastName',
        name: 'last_name',
        label: 'Last Name',
        validationRules: ['notEmpty'],
        type: 'text'
      },
      sortOrder: 20,
      id: 'lastName'
    }
  ].map((f) => {
    if (get(participant, `${f.props.id}`) !== undefined) {
      (f.props as any).value = get(participant, `${f.props.id}`);
    }
    return f;
  });

  const answerFields = participantFields.map((field, index) => ({
    component: { default: ParticipantFieldInput },
    props: {
      field: field.asked ? field : { ...field, label: `${field.label} (not asked)` },
      value: field.value ?? '',
      values: storedValues,
      notApplicable: field.notApplicable === true,
      screen: 'adminParticipant',
      enforceRequired: false
    },
    sortOrder: 30 + index * 10,
    id: `participantFieldInput_${field.code}`
  }));

  return (
    <Card title="General">
      <Card.Session>
        <Area id="participantEditGeneral" coreComponents={[...fields, ...answerFields]} />
      </Card.Session>
    </Card>
  );
}

export const layout = {
  areaId: 'leftSide',
  sortOrder: 10
};

export const query = `
  query Query {
    participant(id: getContextValue("participantUuid", null)) {
      participantId
      firstName
      lastName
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
    participantFieldsToAsk {
      code
      label
      type
      options
      placeholder
      required
      drawnByPlugin
      notApplicableCode
    }
  }
`;
