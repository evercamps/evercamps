import { safeAbsoluteUrl } from '../../email/services/orderEmailData.js';
import { sendEmail } from '../../email/services/sendEmail.js';
import type { SendEmailResult } from '../../email/types.js';
import { AdminInvitationRow, INVITATION_LIFETIME_DAYS } from './adminInvitation.js';

/**
 * Sends the invitation email, in the shop's language. Sent directly (not
 * through an event), so the plain token is never stored. Never throws.
 */
export async function sendAdminInvitationEmail(
  invitation: AdminInvitationRow,
  token: string,
  inviterName: string
): Promise<SendEmailResult> {
  const base = safeAbsoluteUrl('adminInvitation');
  return sendEmail({
    template: 'admin_invitation',
    to: invitation.email,
    data: {
      invitee: { name: invitation.full_name },
      inviter: { name: inviterName },
      acceptUrl: base ? `${base}?token=${encodeURIComponent(token)}` : '',
      expiresInDays: INVITATION_LIFETIME_DAYS
    },
    entity: { type: 'admin_user_invitation', id: invitation.admin_user_invitation_id }
  });
}

/** A warning for the admin when the email didn't go out, otherwise null */
export function invitationEmailWarning(result: SendEmailResult): string | null {
  if (result.status === 'skipped') {
    return 'Email sending is disabled, the invitation was not delivered. Turn sending on and press Resend.';
  }
  if (result.status === 'failed') {
    return `The invitation email could not be sent${result.error ? `: ${result.error}` : ''}. Press Resend to try again.`;
  }
  return null;
}
