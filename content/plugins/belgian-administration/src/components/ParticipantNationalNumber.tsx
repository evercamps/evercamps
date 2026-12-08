import React from 'react';
import { _ } from '@evercamps/evercamps/lib/locale/translate/_';
import { NationalNumberInput } from './NationalNumberInput.js';

// The child's national number in core's participant field slot
// participantField_national_number (#226, ADR-0009). Core gives the field,
// the input names, the stored or typed value, the participant's other
// answers (the birth date to compare with), the screen and the callbacks as
// `areaProps` (core/components/common/ParticipantFieldInputs.tsx).

export interface SlotProps {
  field?: { code: string; label: string; required: boolean; placeholder?: string | null };
  name?: string;
  value?: string | null;
  values?: Record<string, string | null | undefined>;
  screen?: 'productPage' | 'cartEdit' | 'adminParticipant' | 'account';
  enforceRequired?: boolean;
  onChange?: (value: string) => void;
  notApplicableName?: string | null;
  notApplicable?: boolean;
  onNotApplicableChange?: (checked: boolean) => void;
}

export function ParticipantNationalNumber({ areaProps }: { areaProps?: SlotProps }) {
  const field = areaProps?.field;
  if (!field) {
    return null;
  }
  const enforceRequired = areaProps.enforceRequired !== false;
  return (
    <NationalNumberInput
      name={areaProps.name ?? field.code}
      label={field.label}
      value={areaProps.value ?? ''}
      required={field.required && enforceRequired}
      birthDate={areaProps.values?.birth_date ?? null}
      onChange={areaProps.onChange}
      notApplicable={
        areaProps.notApplicableName
          ? {
              name: areaProps.notApplicableName,
              label: _('Not applicable (not a Belgian national)'),
              checked: !!areaProps.notApplicable,
              onChange: areaProps.onNotApplicableChange
            }
          : null
      }
    />
  );
}

export default ParticipantNationalNumber;
