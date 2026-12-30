import type { NextFunction, Request, Response } from 'express';
import { getSetting } from '../../../setting/services/setting.js';
import {
  getParticipantFieldDefinitions,
  getRegistrationFieldDefinitions
} from '../../services/participantFields/fieldService.js';
import {
  normaliseFieldSettingsForSave,
  PARTICIPANT_FIELDS_SETTING,
  REGISTRATION_FIELDS_SETTING
} from '../../services/participantFields/settings.js';

// Extra middleware on the setting module's saveSetting route, before it saves:
// when Camp settings posts the participant or registration fields, store them normalised
// (duplicate codes dropped, fixed states enforced) and keep the entries of
// fields whose plugin is switched off.
export default async (request: Request, response: Response, next: NextFunction) => {
  const body = request.body as Record<string, unknown> | undefined;
  if (!body) {
    next();
    return;
  }
  try {
    for (const [setting, getDefinitions] of [
      [PARTICIPANT_FIELDS_SETTING, getParticipantFieldDefinitions],
      [REGISTRATION_FIELDS_SETTING, getRegistrationFieldDefinitions]
    ] as const) {
      if (body[setting] !== undefined) {
        body[setting] = normaliseFieldSettingsForSave(
          body[setting],
          await getSetting<unknown>(setting, null),
          await getDefinitions()
        );
      }
    }
    next();
  } catch (e: any) {
    response.status(500);
    response.json({ error: { status: 500, message: e.message } });
  }
};
