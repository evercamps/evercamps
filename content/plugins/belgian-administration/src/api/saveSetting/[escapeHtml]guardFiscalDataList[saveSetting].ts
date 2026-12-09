import type { NextFunction, Request, Response } from 'express';
import { checkFiscalDataListChange, FISCAL_DATA_SETTING } from '../../lib/fiscalData.js';
import {
  adminRefs,
  currentAdminUser,
  listAdminUsers,
  savedFiscalDataList,
  writeAuditEntry
} from '../../services/fiscalAuditLog.js';

// Extra middleware on core route saveSetting (POST /api/settings), before it
// saves: who has Fiscal data (#250) can only be changed by the admin users
// who have it (anyone while nobody does), never to nobody once somebody does,
// and every change is written to the audit log. Requests without the
// setting pass through untouched. Core saves any setting posted to it, so
// the check is here and not only on the settings page.
export default async (request: Request, response: Response, next: NextFunction) => {
  const body = request.body as Record<string, unknown> | undefined;
  if (!body || body[FISCAL_DATA_SETTING] === undefined) {
    next();
    return;
  }
  try {
    const user = currentAdminUser(request);
    const admins = await listAdminUsers();
    const result = checkFiscalDataListChange({
      saved: await savedFiscalDataList(),
      posted: body[FISCAL_DATA_SETTING],
      admins: adminRefs(admins),
      userUuid: user?.uuid
    });
    if (!result.ok) {
      response.status(403);
      response.json({ error: { status: 403, message: result.message } });
      return;
    }
    if (!result.changed) {
      // sent back unchanged: nothing to save
      delete body[FISCAL_DATA_SETTING];
      next();
      return;
    }
    body[FISCAL_DATA_SETTING] = result.list;
    await writeAuditEntry(
      { actor: 'admin', adminUserId: Number(user!.admin_user_id) },
      {
        action: 'fiscal_data_changed',
        details: {
          added: admins.filter((a) => result.added.includes(a.uuid)).map((a) => a.adminUserId),
          removed: admins.filter((a) => result.removed.includes(a.uuid)).map((a) => a.adminUserId)
        }
      }
    );
    next();
  } catch (e) {
    response.status(500);
    response.json({ error: { status: 500, message: e instanceof Error ? e.message : String(e) } });
  }
};
