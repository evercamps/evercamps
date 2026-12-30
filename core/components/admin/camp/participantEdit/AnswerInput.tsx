import { TextArea } from '@components/form/fields/Textarea';
import React from 'react';
import { formatDateText, maskDateText } from '../../../../lib/util/dateText.js';

// Inputs for the answers to participant and registration fields on the
// participant page ("Add registration", a registration's answers). That page is
// one form (participantForm), so these are controlled inputs without a name:
// a Field would be saved and validated with the participant.

// A field as the storefront asks it (#225); dates as YYYY-MM-DD.
export interface AnswerField {
  code: string;
  label: string;
  type: 'text' | 'long_text' | 'date' | 'choice' | 'yes_no';
  options: string[];
  placeholder?: string | null;
  value?: string | null;
}

export function TextInput({
  label,
  value,
  onChange,
  placeholder,
  hint,
  type = 'text',
  inputMode
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  hint?: string;
  // Only text, email, password and tel get the form styles (Field.scss):
  // other types sit under the field border and can't be clicked.
  type?: 'text' | 'email' | 'password' | 'tel';
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
}) {
  return (
    <div className="form-field-container mb-4">
      <label>{label}</label>
      <div className="field-wrapper flex flex-grow">
        <input
          type={type}
          inputMode={inputMode}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
        <div className="field-border" />
      </div>
      {hint && <p className="text-textSubdued text-sm mt-1">{hint}</p>}
    </div>
  );
}

function SelectInput({
  label,
  value,
  onChange,
  options
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; text: string }[];
}) {
  return (
    <div className="form-field-container dropdown mb-4">
      <label>{label}</label>
      <div className="field-wrapper flex flex-grow items-baseline">
        <select className="form-field" value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">-</option>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.text}
            </option>
          ))}
        </select>
        <div className="field-border" />
      </div>
    </div>
  );
}

/**
 * One participant or registration field, drawn by its type. A date is typed
 * as DD-MM-YYYY; the server turns it into YYYY-MM-DD.
 */
export function AnswerInput({
  field,
  value,
  onChange
}: {
  field: AnswerField;
  value: string;
  onChange: (value: string) => void;
}) {
  switch (field.type) {
    case 'date':
      return (
        <TextInput
          label={field.label}
          value={formatDateText(value)}
          placeholder={field.placeholder || 'DD-MM-YYYY'}
          onChange={(typed) => onChange(maskDateText(typed))}
        />
      );
    case 'long_text':
      return (
        <div className="mb-4">
          <TextArea
            name={undefined}
            label={field.label}
            value={value}
            placeholder={field.placeholder ?? undefined}
            instruction={undefined}
            error={undefined}
            onChange={onChange}
          />
        </div>
      );
    case 'choice':
      return (
        <SelectInput
          label={field.label}
          value={value}
          onChange={onChange}
          options={field.options.map((option) => ({ value: option, text: option }))}
        />
      );
    case 'yes_no':
      return (
        <SelectInput
          label={field.label}
          value={value}
          onChange={onChange}
          options={[
            { value: 'yes', text: 'Yes' },
            { value: 'no', text: 'No' }
          ]}
        />
      );
    default:
      return (
        <TextInput
          label={field.label}
          value={value}
          placeholder={field.placeholder ?? undefined}
          onChange={onChange}
        />
      );
  }
}
