import type { NextFunction, Request, Response } from 'express';
import { adminRequestContext } from '../../lib/adminRequestContext.js';
import { currentAdminUser } from '../../services/fiscalAuditLog.js';

// Extra middleware on core route addRegistrationAsOrder (POST
// /api/registration-orders): the rest of the request runs knowing its admin
// user, so the payer national number hook can write the audit log (#250).
export default (request: Request, _response: Response, next: NextFunction) => {
  const user = currentAdminUser(request);
  if (!user) {
    next();
    return;
  }
  adminRequestContext.run({ adminUserId: Number(user.admin_user_id) }, () => next());
};
