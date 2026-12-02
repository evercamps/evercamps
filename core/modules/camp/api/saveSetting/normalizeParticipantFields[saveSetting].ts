import type { NextFunction, Request, Response } from 'express';
import { getSetting } from '../../../setting/services/setting.js';
import { getParticipantFieldDefinitions } from '../../services/participantFields/fieldService.js';
import {
  normaliseFieldSettingsForSave,
  PARTICIPANT_FIELDS_SETTING
} from '../../services/participantFields/settings.js';

// Extra middleware on the setting module's saveSetting route, before it saves:
// when Camp settings posts the participant fields, store them normalised
// (duplicate codes dropped, fixed states enforced) and keep the entries of
// fields whose plugin is switched off.
export default async (request: Request, response: Response, next: NextFunction) => {
  const body = request.body as Record<string, unknown> | undefined;
  if (!body || body[PARTICIPANT_FIELDS_SETTING] === undefined) {
    next();
    return;
  }
  try {
    body[PARTICIPANT_FIELDS_SETTING] = normaliseFieldSettingsForSave(
      body[PARTICIPANT_FIELDS_SETTING],
      await getSetting<unknown>(PARTICIPANT_FIELDS_SETTING, null),
      await getParticipantFieldDefinitions()
    );
    next();
  } catch (e: any) {
    response.status(500);
    response.json({ error: { status: 500, message: e.message } });
  }
};
