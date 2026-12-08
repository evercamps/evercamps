import Area from '@components/Area';
import { Field } from '@components/form/Field';
import React from 'react';
import { _ } from '../../lib/locale/translate/_.js';
import { formatDateText } from '../../lib/util/dateText.js';
import { participantFieldSlotId } from '../../modules/camp/services/participantFields/slot.js';
import type { AskedParticipantField } from '../../types/checkout';

// The one renderer of participant fields (#225, ADR-0009), used on the product
// page, cart edit, the admin participant page and the account page. It picks
// the input by type. For a field whose plugin draws its own input, it places
// an Area named after the field (participantField_<code>) and nothing else;
// the plugin's component gets as `areaProps`: the field, the input name, its
// value, the participant's other values (e.g. the birth date typed above),
// the screen, onChange, and for a field that can be answered "not
// applicable" the flag's input name, whether it is ticked and
// onNotApplicableChange.

export type ParticipantFieldScreen = 'productPage' | 'cartEdit' | 'adminParticipant' | 'account';

interface Props {
  fields: AskedParticipantField[];
  values?: Record<string, string | null | undefined>;
  onChange?: (code: string, value: string) => void;
  screen: ParticipantFieldScreen;
  // false on the admin participant page: an organiser may leave a required
  // field empty
  enforceRequired?: boolean;
  // Prefix for input names, when one form holds several participants
  namePrefix?: string;
}

function inputValue(event: unknown): string {
  if (event && typeof event === 'object' && 'target' in (event as any)) {
    return String((event as any).target?.value ?? '');
  }
  return event === undefined || event === null ? '' : String(event);
}

function isYes(value: unknown): boolean {
  return value === true || ['1', 'true', 'yes', 'on'].includes(String(value ?? '').toLowerCase());
}

export function ParticipantFieldInput({
  field,
  value,
  values = {},
  notApplicable = false,
  onChange,
  screen,
  enforceRequired = true,
  namePrefix = ''
}: {
  field: AskedParticipantField;
  value: string;
  // The participant's other answers (only for a field drawn by a plugin)
  values?: Record<string, string | null | undefined>;
  // Answered "not applicable" (a field with notApplicableCode)
  notApplicable?: boolean;
  onChange?: (code: string, value: string) => void;
  screen: ParticipantFieldScreen;
  enforceRequired?: boolean;
  namePrefix?: string;
}) {
  const name = `${namePrefix}${field.code}`;
  const label = field.required && enforceRequired ? `${field.label} *` : field.label;
  const rules = field.required && enforceRequired ? ['notEmpty'] : [];
  const change = (event: unknown) => onChange?.(field.code, inputValue(event));

  if (field.drawnByPlugin) {
    return (
      <Area
        id={participantFieldSlotId(field.code)}
        noOuter
        field={field}
        name={name}
        value={value}
        values={values}
        screen={screen}
        enforceRequired={enforceRequired}
        onChange={(newValue: string) => onChange?.(field.code, newValue)}
        notApplicableName={field.notApplicableCode ? `${namePrefix}${field.notApplicableCode}` : null}
        notApplicable={notApplicable}
        onNotApplicableChange={(checked: boolean) => {
          if (field.notApplicableCode) {
            onChange?.(field.notApplicableCode, checked ? 'yes' : '');
          }
        }}
      />
    );
  }

  switch (field.type) {
    case 'long_text':
      return (
        <Field id={name} name={name} type="textarea" label={label} value={value} validationRules={rules} onChange={change} />
      );
    case 'date':
      // Typed as DD-MM-YYYY instead of a calendar: a birth date is years
      // back, and scrolling a calendar there is slow.
      return (
        <Field
          id={name}
          name={name}
          type="dateText"
          label={label}
          placeholder={field.placeholder || 'DD-MM-YYYY'}
          value={value}
          validationRules={[...rules, 'date', ...(field.code === 'birth_date' ? ['notInFuture'] : [])]}
          onChange={change}
        />
      );
    case 'choice':
      return (
        <Field
          id={name}
          name={name}
          type="select"
          label={label}
          value={value}
          disableDefaultOption={false}
          placeholder={_('Please select')}
          options={(field.options ?? []).map((option) => ({ value: option, text: option }))}
          validationRules={rules}
          onChange={change}
        />
      );
    case 'yes_no':
      return (
        <Field
          id={name}
          name={name}
          type="select"
          label={label}
          value={value}
          disableDefaultOption={false}
          placeholder={_('Please select')}
          options={[
            { value: 'yes', text: _('Yes') },
            { value: 'no', text: _('No') }
          ]}
          validationRules={rules}
          onChange={change}
        />
      );
    default:
      return (
        <Field
          id={name}
          name={name}
          type="text"
          label={label}
          placeholder={field.placeholder ?? undefined}
          value={value}
          validationRules={rules}
          onChange={change}
        />
      );
  }
}

export default function ParticipantFieldInputs({
  fields,
  values = {},
  onChange,
  screen,
  enforceRequired = true,
  namePrefix = ''
}: Props) {
  return (
    <>
      {fields.map((field) => (
        <div key={field.code} className="mb-4 participant-field">
          <ParticipantFieldInput
            field={field}
            value={values[field.code] ?? ''}
            values={values}
            notApplicable={!!field.notApplicableCode && isYes(values[field.notApplicableCode])}
            onChange={onChange}
            screen={screen}
            enforceRequired={enforceRequired}
            namePrefix={namePrefix}
          />
        </div>
      ))}
    </>
  );
}

/** "Label: answer" lines for the answers that were given (cart summary). */
export function participantFieldAnswerLines(
  fields: AskedParticipantField[],
  values: Record<string, unknown>
): { code: string; label: string; text: string }[] {
  return fields
    .map((field) => {
      const raw = values[field.code];
      const value = raw === undefined || raw === null ? '' : String(raw);
      if (value === '') return null;
      const text =
        field.type === 'yes_no'
          ? value === 'yes'
            ? _('Yes')
            : value === 'no'
              ? _('No')
              : value
          : field.type === 'date'
            ? formatDateText(value)
            : value;
      return { code: field.code, label: field.label, text };
    })
    .filter((line): line is { code: string; label: string; text: string } => line !== null);
}
