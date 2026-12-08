import React from 'react';
import { NationalNumberInput } from './NationalNumberInput.js';

// The child's national number in core's participant field slot
// participantField_national_number (#226, ADR-0009). Core gives the field,
// the input names, the stored or typed value, the participant's other
// answers (the birth date to compare with), the screen and onChange as
// `areaProps` (core/components/common/ParticipantFieldInputs.tsx). Always
// optional (#247): the field is never required. A saved number comes
// masked (#249) and stays in the input until it is edited.

export interface SlotProps {
  field?: { code: string; label: string; required: boolean; placeholder?: string | null };
  name?: string;
  value?: string | null;
  values?: Record<string, string | null | undefined>;
  screen?: 'productPage' | 'cartEdit' | 'adminParticipant' | 'account';
  enforceRequired?: boolean;
  onChange?: (value: string) => void;
}

export function ParticipantNationalNumber({ areaProps }: { areaProps?: SlotProps }) {
  const field = areaProps?.field;
  if (!field) {
    return null;
  }
  return (
    <NationalNumberInput
      name={areaProps.name ?? field.code}
      label={field.label}
      value={areaProps.value ?? ''}
      birthDate={areaProps.values?.birth_date ?? null}
      onChange={areaProps.onChange}
    />
  );
}

export default ParticipantNationalNumber;
