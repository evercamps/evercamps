import { describe, expect, it } from '@jest/globals';
import {
  hashInvitationToken,
  INVITATION_LIFETIME_MS,
  isInvitationExpired,
  newInvitationToken,
  normalizeEmail,
  validateInvitationPassword
} from '../../services/adminInvitation.js';
import { invitationEmailWarning } from '../../services/sendAdminInvitationEmail.js';

// Admin invitations (#243): a link valid for 7 days, stored only as a hash.

describe('invitation token', () => {
  it('stores only the sha256 of a random token', () => {
    const { token, tokenHash } = newInvitationToken();
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(tokenHash).toBe(hashInvitationToken(token));
    expect(tokenHash).not.toBe(token);
    expect(newInvitationToken().token).not.toBe(token);
  });

  it('expires 7 days after it was made', () => {
    const now = new Date('2026-12-08T10:00:00Z');
    const { expiresAt } = newInvitationToken(now);
    expect(expiresAt.getTime() - now.getTime()).toBe(7 * 24 * 60 * 60 * 1000);
    expect(INVITATION_LIFETIME_MS).toBe(7 * 24 * 60 * 60 * 1000);
  });

  it('is expired from the moment expires_at is reached', () => {
    const expires_at = new Date('2026-12-15T10:00:00Z');
    expect(isInvitationExpired({ expires_at }, new Date('2026-12-15T09:59:59Z'))).toBe(false);
    expect(isInvitationExpired({ expires_at }, new Date('2026-12-15T10:00:00Z'))).toBe(true);
  });
});

describe('invitation password', () => {
  it('needs at least 8 characters', () => {
    expect(validateInvitationPassword('short', 'short')).toMatch(/at least 8/);
    expect(validateInvitationPassword(undefined, undefined)).toMatch(/at least 8/);
  });

  it('must be repeated exactly', () => {
    expect(validateInvitationPassword('long enough', 'long enougH')).toBe('Passwords do not match');
    expect(validateInvitationPassword('long enough', 'long enough')).toBeNull();
  });
});

describe('invitation email', () => {
  it('normalizes emails to compare them', () => {
    expect(normalizeEmail('  An.Peeters@Example.COM ')).toBe('an.peeters@example.com');
  });

  it('warns the admin when the email did not go out', () => {
    expect(invitationEmailWarning({ status: 'sent' })).toBeNull();
    expect(invitationEmailWarning({ status: 'skipped' })).toMatch(/sending is disabled/);
    expect(invitationEmailWarning({ status: 'failed', error: 'SMTP down' })).toMatch(/SMTP down/);
  });
});
