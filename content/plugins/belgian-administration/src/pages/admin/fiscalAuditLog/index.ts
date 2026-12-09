import type { NextFunction, Request, Response } from 'express';
import { setContextValue } from '../../../core.js';
import { currentAdminUser, fiscalDataAccess } from '../../../services/fiscalAuditLog.js';

// The audit log of national numbers (#250): only for admin users with
// Fiscal data; everyone else gets the not-found page.
export default async (request: Request, response: Response, next: NextFunction) => {
  try {
    const user = currentAdminUser(request);
    if (!user || !(await fiscalDataAccess(user.uuid)).hasFiscalData) {
      response.status(404);
      next();
      return;
    }
    const year = parseInt(String(request.query.year ?? ''), 10);
    const page = parseInt(String(request.query.page ?? ''), 10);
    setContextValue(request, 'auditAction', typeof request.query.action === 'string' ? request.query.action : null);
    setContextValue(request, 'auditYear', year >= 2000 && year <= 2100 ? year : null);
    setContextValue(request, 'auditPage', page > 0 ? page : 1);
    setContextValue(request, 'pageInfo', {
      title: 'Audit log',
      description: 'Who exported, downloaded, edited or cleared national numbers'
    });
    next();
  } catch (e) {
    next(e);
  }
};
