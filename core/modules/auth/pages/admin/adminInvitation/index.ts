import type { Response, NextFunction } from 'express';
import { EvercampsRequest } from '../../../../../types/request.js';
import { setContextValue } from '../../../../graphql/services/contextHelper.js';

// Public: the invitee has no account yet. The token is checked by the
// adminInvitationByToken query and again when the password is set.
export default (request: EvercampsRequest, response: Response, next: NextFunction) => {
  const { token } = request.query;
  setContextValue(request, 'invitationToken', typeof token === 'string' ? token : '');
  setContextValue(request, 'pageInfo', {
    title: 'Accept invitation',
    description: 'Set your admin password'
  });
  next();
};
