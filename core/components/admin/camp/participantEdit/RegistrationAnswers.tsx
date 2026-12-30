import { AnswerInput, type AnswerField } from '@components/admin/camp/participantEdit/AnswerInput';
import { participantFieldAnswerLines } from '@components/common/ParticipantFieldInputs';
import React from 'react';
import { toast } from 'react-toastify';
import type { AskedParticipantField } from '../../../../types/checkout';

// One registration's answers to the registration fields (GLOSSARY), in the
// registrations list of the participant page: shown, and edited in place.
// Nothing is required here.

type RegistrationAnswer = AskedParticipantField & AnswerField & { value: string | null };

interface Props {
  fields: RegistrationAnswer[];
  saveApi: string;
  onSaved: () => void;
}

export default function RegistrationAnswers({ fields, saveApi, onSaved }: Props) {
  // The values being edited, or null when only shown
  const [values, setValues] = React.useState<Record<string, string> | null>(null);
  const [saving, setSaving] = React.useState(false);
  const current = Object.fromEntries(fields.map((field) => [field.code, field.value ?? '']));

  if (fields.length === 0) {
    return null;
  }

  const save = async () => {
    setSaving(true);
    try {
      const response = await fetch(saveApi, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(values)
      });
      const json = await response.json();
      if (json.error) {
        throw new Error(json.error.message);
      }
      toast.success('Answers saved');
      setValues(null);
      onSaved();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  if (values === null) {
    return (
      <div className="mt-2">
        {participantFieldAnswerLines(fields, current).map((line) => (
          <div key={line.code} className="whitespace-pre-line">
            <span className="font-semibold">{line.label}: </span>
            {line.text}
          </div>
        ))}
        <a
          href="#"
          className="text-interactive"
          onClick={(e) => {
            e.preventDefault();
            setValues(current);
          }}
        >
          Edit answers
        </a>
      </div>
    );
  }

  return (
    <div className="mt-4">
      {fields.map((field) => (
        <AnswerInput
          key={field.code}
          field={field}
          value={values[field.code] ?? ''}
          onChange={(value) => setValues({ ...values, [field.code]: value })}
        />
      ))}
      <div className="flex gap-4">
        <button type="button" className="button primary" disabled={saving} onClick={save}>
          Save answers
        </button>
        <button type="button" className="button secondary" disabled={saving} onClick={() => setValues(null)}>
          Cancel
        </button>
      </div>
    </div>
  );
}
