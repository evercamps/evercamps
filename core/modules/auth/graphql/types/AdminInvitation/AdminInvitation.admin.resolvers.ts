import { buildUrl } from '../../../../../lib/router/buildUrl.js';
import {
  AdminInvitationRow,
  findUsableInvitation,
  isInvitationExpired,
  listInvitations
} from '../../../services/adminInvitation.js';

function toGraphql(row: AdminInvitationRow) {
  return {
    uuid: row.uuid,
    email: row.email,
    fullName: row.full_name,
    createdAt: new Date(row.created_at).toISOString(),
    expiresAt: new Date(row.expires_at).toISOString(),
    expired: isInvitationExpired(row)
  };
}

export default {
  Query: {
    adminInvitations: async (_: unknown, __: unknown, { pool }: { pool: any }) =>
      (await listInvitations(pool)).map(toGraphql),
    // Used by the public accept page: null when the token is unknown, used,
    // revoked or expired.
    adminInvitationByToken: async (
      _: unknown,
      { token }: { token?: string },
      { pool }: { pool: any }
    ) => {
      const invitation = await findUsableInvitation(pool, token);
      return invitation ? toGraphql(invitation) : null;
    }
  },
  AdminInvitation: {
    resendUrl: (invitation: { uuid: string }) =>
      buildUrl('resendAdminInvitation', { id: invitation.uuid }),
    revokeUrl: (invitation: { uuid: string }) =>
      buildUrl('revokeAdminInvitation', { id: invitation.uuid })
  }
};
