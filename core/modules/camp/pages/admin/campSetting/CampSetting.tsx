import { Card } from '@components/admin/cms/Card';
import SettingMenu from '@components/admin/setting/SettingMenu';
import { Input } from '@components/form/fields/Input';
import { Select } from '@components/form/fields/Select';
import { TextArea } from '@components/form/fields/Textarea';
import { Toggle } from '@components/form/fields/Toggle';
import { Form } from '@components/form/Form';
import React, { useState } from 'react';
import { toast } from 'react-toastify';

// Participant fields (#225, ADR-0009): every field from core, active plugins
// and the organiser, with Not asked / Optional / Required, a label and a
// position. Saved as the setting participant_fields (the camp module
// normalises it on save and keeps entries of switched-off plugins). The
// organiser creates, changes, deletes and erases the answers of their own
// fields through the participantFields API. The registration fields are a
// second list that works the same way (setting registration_fields); the
// organiser creates all of those.

type FieldType = 'text' | 'long_text' | 'date' | 'choice' | 'yes_no';
type FieldState = 'not_asked' | 'optional' | 'required';

interface ParticipantFieldSetting {
  code: string;
  label: string;
  defaultLabel: string;
  type: FieldType;
  options: string[];
  source: 'core' | 'plugin' | 'organiser';
  state: FieldState;
  stateLocked: boolean;
  neverRequired: boolean;
  drawnByPlugin: boolean;
  hasCondition: boolean;
  hasAnswers: boolean;
  updateApi?: string | null;
  deleteApi?: string | null;
  eraseAnswersApi?: string | null;
}

const TYPE_LABELS: Record<FieldType, string> = {
  text: 'Text',
  long_text: 'Long text',
  date: 'Date',
  choice: 'Choice list',
  yes_no: 'Yes / no'
};

const SOURCE_LABELS: Record<ParticipantFieldSetting['source'], string> = {
  core: 'evercamps',
  plugin: 'Plugin',
  organiser: 'Your field'
};

async function callApi(url: string, method: string, body?: unknown): Promise<any> {
  const response = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const json = await response.json();
  if (json.error) {
    throw new Error(json.error.message);
  }
  return json.data;
}

interface Draft {
  label: string;
  type: FieldType;
  options: string;
}

const EMPTY_DRAFT: Draft = { label: '', type: 'text', options: '' };

// Create or change an organiser field. Its inputs have no name, so they're
// not posted with the settings form (TextArea's prop types ask for a name;
// in development that only logs a warning).
function OrganiserFieldEditor({
  draft,
  setDraft,
  typeLocked,
  onSave,
  onCancel,
  saving
}: {
  draft: Draft;
  setDraft: (draft: Draft) => void;
  typeLocked: boolean;
  onSave: () => void;
  onCancel: () => void;
  saving: boolean;
}) {
  return (
    <div className="border border-divider rounded p-4 mt-4">
      <div className="grid grid-cols-2 gap-4">
        <div>
          <Input
            label="Label"
            value={draft.label}
            onChange={(e) => setDraft({ ...draft, label: e.target.value })}
          />
        </div>
        <div>
          {typeLocked ? (
            <Input
              label="Type"
              value={TYPE_LABELS[draft.type]}
              disabled
              instruction="The type can't change while participants or registrations have an answer."
            />
          ) : (
            <Select
              label="Type"
              value={draft.type}
              onChange={(e) => setDraft({ ...draft, type: e.target.value as FieldType })}
              options={(Object.keys(TYPE_LABELS) as FieldType[]).map((type) => ({
                value: type,
                text: TYPE_LABELS[type]
              }))}
            />
          )}
        </div>
      </div>
      {draft.type === 'choice' && (
        <div className="mt-4">
          <TextArea
            name={undefined}
            label="Options"
            instruction="One option per line."
            placeholder={undefined}
            error={undefined}
            value={draft.options}
            onChange={(options: string) => setDraft({ ...draft, options })}
          />
        </div>
      )}
      <div className="flex gap-4 mt-4">
        <button type="button" className="button primary" disabled={saving} onClick={onSave}>
          Save field
        </button>
        <button type="button" className="button secondary" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function FieldList({
  title,
  description,
  subject,
  initialFields,
  createFieldApi
}: {
  title: string;
  description: string;
  // What the fields are about; also decides the setting they're saved in
  subject: 'participant' | 'registration';
  initialFields: ParticipantFieldSetting[];
  createFieldApi: string;
}) {
  const setting = `${subject}_fields`;
  const [fields, setFields] = useState<ParticipantFieldSetting[]>(initialFields);
  // The organiser field being edited ('' = a new one), or null
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [saving, setSaving] = useState(false);

  const update = (index: number, change: Partial<ParticipantFieldSetting>) =>
    setFields((previous) => previous.map((f, i) => (i === index ? { ...f, ...change } : f)));

  const move = (index: number, by: number) =>
    setFields((previous) => {
      const target = index + by;
      if (target < 0 || target >= previous.length) return previous;
      const next = [...previous];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });

  const startEdit = (field?: ParticipantFieldSetting) => {
    setEditing(field ? field.code : '');
    setDraft(
      field
        ? { label: field.defaultLabel, type: field.type, options: field.options.join('\n') }
        : EMPTY_DRAFT
    );
  };

  const saveDraft = async () => {
    setSaving(true);
    try {
      const body = { label: draft.label, type: draft.type, options: draft.options };
      if (editing === '') {
        const created = await callApi(createFieldApi, 'POST', { ...body, subject });
        // A new field is asked as Optional once the settings are saved.
        setFields((previous) => [
          ...previous,
          {
            code: created.code,
            label: created.label,
            defaultLabel: created.label,
            type: created.type,
            options: created.options ?? [],
            source: 'organiser',
            state: 'optional',
            stateLocked: false,
            neverRequired: false,
            drawnByPlugin: false,
            hasCondition: false,
            hasAnswers: false,
            updateApi: `${createFieldApi}/${created.code}`,
            deleteApi: `${createFieldApi}/${created.code}`,
            eraseAnswersApi: `${createFieldApi}/${created.code}/erase`
          }
        ]);
        toast.success('Field created. Save the settings to start asking it.');
      } else {
        const field = fields.find((f) => f.code === editing)!;
        const changed = await callApi(field.updateApi!, 'PATCH', body);
        setFields((previous) =>
          previous.map((f) =>
            f.code === editing
              ? {
                  ...f,
                  label: f.label === f.defaultLabel ? changed.label : f.label,
                  defaultLabel: changed.label,
                  type: changed.type,
                  options: changed.options ?? []
                }
              : f
          )
        );
        toast.success('Field saved');
      }
      setEditing(null);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (field: ParticipantFieldSetting) => {
    // eslint-disable-next-line no-alert
    if (!window.confirm(`Delete the field "${field.defaultLabel}"?`)) return;
    try {
      await callApi(field.deleteApi!, 'DELETE');
      setFields((previous) => previous.filter((f) => f.code !== field.code));
      toast.success('Field deleted');
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const erase = async (field: ParticipantFieldSetting) => {
    // eslint-disable-next-line no-alert
    const typed = window.prompt(
      `This removes every answer to "${field.defaultLabel}" from all participants and registrations. It can't be undone.\n\nType the label of the field to confirm:`
    );
    if (typed === null) return;
    try {
      await callApi(field.eraseAnswersApi!, 'POST', { confirm: typed });
      setFields((previous) => previous.map((f) => (f.code === field.code ? { ...f, hasAnswers: false } : f)));
      toast.success('Answers erased');
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  return (
    <Card.Session title={title}>
      <p className="text-textSubdued mb-4">{description}</p>
      <table className="listing sticky">
        <thead>
          <tr>
            <th>Order</th>
            <th>Field</th>
            <th>Label</th>
            <th>Asked</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {fields.map((field, index) => (
            <tr key={field.code}>
              <td className="whitespace-nowrap">
                <input type="hidden" name={`${setting}[${index}][code]`} value={field.code} />
                <input type="hidden" name={`${setting}[${index}][position]`} value={index} />
                <button type="button" className="px-1" disabled={index === 0} onClick={() => move(index, -1)} aria-label="Move up">
                  ▲
                </button>
                <button
                  type="button"
                  className="px-1"
                  disabled={index === fields.length - 1}
                  onClick={() => move(index, 1)}
                  aria-label="Move down"
                >
                  ▼
                </button>
              </td>
              <td>
                <div>{field.defaultLabel}</div>
                <div className="text-sm text-textSubdued">
                  {SOURCE_LABELS[field.source]} · {TYPE_LABELS[field.type] ?? field.type}
                  {field.hasCondition && ' · only for some camps'}
                  {field.drawnByPlugin && ' · input drawn by its plugin'}
                </div>
              </td>
              <td>
                <Input
                  name={`${setting}[${index}][label]`}
                  value={field.label === field.defaultLabel ? '' : field.label}
                  placeholder={field.defaultLabel}
                  onChange={(e) => update(index, { label: e.target.value || field.defaultLabel })}
                />
              </td>
              <td>
                {field.stateLocked ? (
                  <>
                    <input type="hidden" name={`${setting}[${index}][state]`} value={field.state} />
                    <span title="Always optional, and only asked when the variant has a member price">
                      {field.state === 'optional' ? 'Optional' : field.state}
                    </span>
                  </>
                ) : (
                  <Select
                    name={`${setting}[${index}][state]`}
                    value={field.state}
                    onChange={(e) => update(index, { state: e.target.value as FieldState })}
                    options={[
                      { value: 'not_asked', text: 'Not asked' },
                      { value: 'optional', text: 'Optional' },
                      ...(field.neverRequired ? [] : [{ value: 'required', text: 'Required' }])
                    ]}
                  />
                )}
              </td>
              <td className="whitespace-nowrap">
                {field.source === 'organiser' && (
                  <div className="flex gap-2">
                    <a href="#" className="text-interactive" onClick={(e) => { e.preventDefault(); startEdit(field); }}>
                      Edit
                    </a>
                    <a href="#" className="text-critical" onClick={(e) => { e.preventDefault(); remove(field); }}>
                      Delete
                    </a>
                    {field.hasAnswers && (
                      <a href="#" className="text-critical" onClick={(e) => { e.preventDefault(); erase(field); }}>
                        Erase answers
                      </a>
                    )}
                  </div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {editing !== null ? (
        <OrganiserFieldEditor
          draft={draft}
          setDraft={setDraft}
          typeLocked={editing !== '' && fields.find((f) => f.code === editing)?.hasAnswers === true}
          onSave={saveDraft}
          onCancel={() => setEditing(null)}
          saving={saving}
        />
      ) : (
        <div className="mt-4">
          <button type="button" className="button secondary" onClick={() => startEdit()}>
            + Add your own field
          </button>
        </div>
      )}
    </Card.Session>
  );
}

interface Props {
  saveSettingApi: string;
  createParticipantFieldApi: string;
  setting: {
    memberPricesEnabled?: boolean;
  };
  participantFieldSettings?: ParticipantFieldSetting[];
  registrationFieldSettings?: ParticipantFieldSetting[];
}

export default function CampSetting({
  saveSettingApi,
  createParticipantFieldApi,
  setting: { memberPricesEnabled = false },
  participantFieldSettings = [],
  registrationFieldSettings = []
}: Props) {
  return (
    <div className="main-content-inner">
      <div className="grid grid-cols-6 gap-x-8 grid-flow-row">
        <div className="col-span-2">
          <SettingMenu />
        </div>
        <div className="col-span-4">
          <Form
            method="POST"
            id="campSetting"
            action={saveSettingApi}
            onSuccess={(response: any) => {
              if (!response.error) {
                toast.success('Setting saved');
              } else {
                toast.error(response.error.message);
              }
            }}
          >
            <Card>
              <FieldList
                title="Participant fields"
                description="What you want to know about each participant when they are registered. Fields are asked in this order on the product page, in the cart, on the admin participant page and on the account page."
                subject="participant"
                initialFields={participantFieldSettings}
                createFieldApi={createParticipantFieldApi}
              />
            </Card>
            <Card>
              <FieldList
                title="Registration fields"
                description="What you want to know about one registration, such as remarks. Asked again for every registration, after the participant fields, and kept with that registration only."
                subject="registration"
                initialFields={registrationFieldSettings}
                createFieldApi={createParticipantFieldApi}
              />
            </Card>
            {/* Off by default (#210). Turning it off keeps the stored member
                prices and membership numbers; they're just ignored. */}
            <Card>
              <Card.Session title="Member prices">
                <Toggle
                  name="memberPricesEnabled"
                  value={memberPricesEnabled}
                  instruction="When on, variants can have a member price and registering asks for an optional membership number. When off, everyone pays the normal price and member prices are hidden, but kept."
                />
              </Card.Session>
            </Card>
          </Form>
        </div>
      </div>
    </div>
  );
}

export const layout = {
  areaId: 'content',
  sortOrder: 10
};

export const query = `
  query Query {
    saveSettingApi: url(routeId: "saveSetting")
    createParticipantFieldApi: url(routeId: "createParticipantField")
    setting {
      memberPricesEnabled
    }
    participantFieldSettings {
      code
      label
      defaultLabel
      type
      options
      source
      state
      stateLocked
      neverRequired
      drawnByPlugin
      hasCondition
      hasAnswers
      updateApi
      deleteApi
      eraseAnswersApi
    }
    registrationFieldSettings {
      code
      label
      defaultLabel
      type
      options
      source
      state
      stateLocked
      neverRequired
      drawnByPlugin
      hasCondition
      hasAnswers
      updateApi
      deleteApi
      eraseAnswersApi
    }
  }
`;
