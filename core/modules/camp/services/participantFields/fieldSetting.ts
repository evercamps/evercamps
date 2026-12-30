import { buildUrl } from '../../../../lib/router/buildUrl.js';
import { fieldHasAnswers } from './organiserFields.js';
import type { ParticipantFieldWithSetting } from './settings.js';

/** A participant or registration field as Camp settings lists it (ParticipantFieldSetting). */
export async function toFieldSetting(connection: unknown, field: ParticipantFieldWithSetting, index: number) {
  const organiser = field.source === 'organiser';
  return {
    code: field.code,
    label: field.label,
    defaultLabel: field.defaultLabel,
    type: field.type,
    options: field.options ?? [],
    source: field.source ?? 'plugin',
    state: field.state,
    stateLocked: field.fixedState !== undefined,
    neverRequired: field.neverRequired === true,
    position: index,
    drawnByPlugin: field.drawnByPlugin === true,
    hasCondition: typeof field.condition === 'function',
    hasAnswers: organiser ? await fieldHasAnswers(connection, field.code) : false,
    updateApi: organiser ? buildUrl('updateParticipantField', { code: field.code }) : null,
    deleteApi: organiser ? buildUrl('deleteParticipantField', { code: field.code }) : null,
    eraseAnswersApi: organiser ? buildUrl('eraseParticipantFieldAnswers', { code: field.code }) : null
  };
}
