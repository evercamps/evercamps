import { createHash, randomBytes } from 'crypto';
import { hashPassword } from '../../../lib/util/passwordHelper.js';

// Admin invitations (GLOSSARY: Admin invitation, #243). An admin invites
// someone by name and email; they get a link, valid for 7 days and usable
// once, to set their own password. The admin_user row is only created when
// the invitation is accepted. Only the sha256 of the token is stored.
//
// Every function takes the connection to run on (a pg Pool, PoolClient or
// Client), so the caller decides the transaction.

export const INVITATION_LIFETIME_DAYS = 7;
export const INVITATION_LIFETIME_MS = INVITATION_LIFETIME_DAYS * 24 * 60 * 60 * 1000;
export const MIN_PASSWORD_LENGTH = 8;

export interface Queryable {
  query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }>;
}

function db(connection: unknown): Queryable {
  return connection as Queryable;
}

export interface AdminInvitationRow {
  admin_user_invitation_id: number;
  uuid: string;
  email: string;
  full_name: string;
  token_hash: string;
  invited_by: number | null;
  created_at: Date;
  expires_at: Date;
}

export class InvitationError extends Error {}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

export function normalizeEmail(email: unknown): string {
  return String(email ?? '').trim().toLowerCase();
}

export function hashInvitationToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** A new random token, its hash (stored) and when it expires */
export function newInvitationToken(now: Date = new Date()): {
  token: string;
  tokenHash: string;
  expiresAt: Date;
} {
  const token = randomBytes(32).toString('hex');
  return {
    token,
    tokenHash: hashInvitationToken(token),
    expiresAt: new Date(now.getTime() + INVITATION_LIFETIME_MS)
  };
}

export function isInvitationExpired(
  invitation: Pick<AdminInvitationRow, 'expires_at'>,
  now: Date = new Date()
): boolean {
  return new Date(invitation.expires_at).getTime() <= now.getTime();
}

/** The error message for a password the invitee chose, or null when it's fine */
export function validateInvitationPassword(
  password: unknown,
  confirmation: unknown
): string | null {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters long`;
  }
  if (password !== confirmation) {
    return 'Passwords do not match';
  }
  return null;
}

/** Whether the email belongs to an admin user or a pending invitation */
export async function isAdminEmailTaken(
  connection: unknown,
  email: string,
  ignoreInvitationUuid?: string
): Promise<'admin_user' | 'invitation' | null> {
  const normalized = normalizeEmail(email);
  const { rows: users } = await db(connection).query(
    'SELECT 1 FROM admin_user WHERE LOWER(email) = $1 LIMIT 1',
    [normalized]
  );
  if (users.length) {
    return 'admin_user';
  }
  const { rows: invitations } = await db(connection).query(
    `SELECT 1 FROM admin_user_invitation
     WHERE LOWER(email) = $1 AND ($2::uuid IS NULL OR uuid <> $2::uuid) LIMIT 1`,
    [normalized, ignoreInvitationUuid ?? null]
  );
  return invitations.length ? 'invitation' : null;
}

export async function createInvitation(
  connection: unknown,
  input: { fullName: string; email: string; invitedBy: number | null },
  now: Date = new Date()
): Promise<{ invitation: AdminInvitationRow; token: string }> {
  const fullName = String(input.fullName ?? '').trim();
  const email = normalizeEmail(input.email);
  if (!fullName) {
    throw new InvitationError('Full name is required');
  }
  const taken = await isAdminEmailTaken(connection, email);
  if (taken === 'admin_user') {
    throw new InvitationError('An admin user with this email already exists');
  }
  if (taken === 'invitation') {
    throw new InvitationError('This email has already been invited');
  }
  const { token, tokenHash, expiresAt } = newInvitationToken(now);
  const { rows } = await db(connection).query(
    `INSERT INTO admin_user_invitation (email, full_name, token_hash, invited_by, created_at, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [email, fullName, tokenHash, input.invitedBy, now, expiresAt]
  );
  return { invitation: rows[0], token };
}

/** New token and 7 more days; the old link stops working */
export async function renewInvitation(
  connection: unknown,
  uuid: string,
  now: Date = new Date()
): Promise<{ invitation: AdminInvitationRow; token: string } | null> {
  if (!isUuid(uuid)) {
    return null;
  }
  const { token, tokenHash, expiresAt } = newInvitationToken(now);
  const { rows } = await db(connection).query(
    `UPDATE admin_user_invitation
     SET token_hash = $2, created_at = $3, expires_at = $4
     WHERE uuid = $1 RETURNING *`,
    [uuid, tokenHash, now, expiresAt]
  );
  return rows[0] ? { invitation: rows[0], token } : null;
}

export async function revokeInvitation(connection: unknown, uuid: string): Promise<boolean> {
  if (!isUuid(uuid)) {
    return false;
  }
  const { rows } = await db(connection).query(
    'DELETE FROM admin_user_invitation WHERE uuid = $1 RETURNING admin_user_invitation_id',
    [uuid]
  );
  return rows.length > 0;
}

/** The invitation for a token, or null when unknown, used, revoked or expired */
export async function findUsableInvitation(
  connection: unknown,
  token: unknown,
  now: Date = new Date()
): Promise<AdminInvitationRow | null> {
  if (typeof token !== 'string' || token === '') {
    return null;
  }
  const { rows } = await db(connection).query(
    'SELECT * FROM admin_user_invitation WHERE token_hash = $1',
    [hashInvitationToken(token)]
  );
  const invitation: AdminInvitationRow | undefined = rows[0];
  if (!invitation || isInvitationExpired(invitation, now)) {
    return null;
  }
  return invitation;
}

export async function listInvitations(connection: unknown): Promise<AdminInvitationRow[]> {
  const { rows } = await db(connection).query(
    'SELECT * FROM admin_user_invitation ORDER BY created_at DESC'
  );
  return rows;
}

/**
 * Creates the admin user and deletes the invitation, so the link works once.
 * Run it in a transaction: the invitation row is locked until the end.
 */
export async function acceptInvitation(
  connection: unknown,
  token: unknown,
  password: string,
  now: Date = new Date()
): Promise<{ adminUserId: number; email: string }> {
  if (typeof token !== 'string' || token === '') {
    throw new InvitationError('This invitation is no longer valid');
  }
  const { rows } = await db(connection).query(
    'SELECT * FROM admin_user_invitation WHERE token_hash = $1 FOR UPDATE',
    [hashInvitationToken(token)]
  );
  const invitation: AdminInvitationRow | undefined = rows[0];
  if (!invitation || isInvitationExpired(invitation, now)) {
    throw new InvitationError('This invitation is no longer valid');
  }
  if ((await isAdminEmailTaken(connection, invitation.email, invitation.uuid)) === 'admin_user') {
    throw new InvitationError('An admin user with this email already exists');
  }
  const { rows: users } = await db(connection).query(
    `INSERT INTO admin_user (email, full_name, password)
     VALUES ($1, $2, $3) RETURNING admin_user_id, email`,
    [invitation.email, invitation.full_name, hashPassword(password)]
  );
  await db(connection).query(
    'DELETE FROM admin_user_invitation WHERE admin_user_invitation_id = $1',
    [invitation.admin_user_invitation_id]
  );
  return { adminUserId: users[0].admin_user_id, email: users[0].email };
}
