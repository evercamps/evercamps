import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import pg from 'pg';
import 'dotenv/config';
import {
  acceptInvitation,
  createInvitation,
  findUsableInvitation,
  INVITATION_LIFETIME_MS,
  InvitationError,
  renewInvitation,
  revokeInvitation
} from '../../services/adminInvitation.js';

// Admin invitations (#243): invite by email, accept once within 7 days.
// Runs against the Postgres in .env, inside one transaction that is always
// rolled back, so the database is never changed.
//
// Opt-in: RUN_DB_TESTS=1. Skipped otherwise (and when the DB can't be reached).

const client = new pg.Client({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT) || 5432,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME
});

async function canConnect(): Promise<boolean> {
  if (process.env.RUN_DB_TESTS !== '1') return false;
  try {
    await client.connect();
    return true;
  } catch {
    return false;
  }
}

const dbAvailable = await canConnect();
const describeDb = dbAvailable ? describe : describe.skip;

let seq = 0;
function uniqueEmail(): string {
  seq += 1;
  return `admin-243-${Date.now()}-${seq}@example.test`;
}

function invite(email = uniqueEmail(), now?: Date) {
  return createInvitation(client, { fullName: 'An Peeters', email, invitedBy: null }, now);
}

async function adminUser(email: string): Promise<any> {
  const { rows } = await client.query('SELECT * FROM admin_user WHERE email = $1', [email]);
  return rows[0];
}

describeDb('admin invitations (#243)', () => {
  beforeAll(async () => {
    await client.query('BEGIN');
  });

  afterAll(async () => {
    await client.query('ROLLBACK');
    await client.end();
  });

  beforeEach(async () => {
    await client.query('SAVEPOINT test');
  });

  afterEach(async () => {
    await client.query('ROLLBACK TO SAVEPOINT test');
  });

  it('creates the admin user on accept, with the invited name and email, and removes the invitation', async () => {
    const email = uniqueEmail();
    const { token } = await invite(` ${email.toUpperCase()} `);

    const accepted = await acceptInvitation(client, token, 'a long password');

    expect(accepted.email).toBe(email);
    const user = await adminUser(email);
    expect(user).toMatchObject({ full_name: 'An Peeters', status: true });
    expect(user.password).not.toBe('a long password');
    expect(await findUsableInvitation(client, token)).toBeNull();
  });

  it('works only once', async () => {
    const { token } = await invite();
    await acceptInvitation(client, token, 'a long password');

    await expect(acceptInvitation(client, token, 'another password')).rejects.toThrow(
      'This invitation is no longer valid'
    );
  });

  it('does not work after 7 days', async () => {
    const created = new Date(Date.now() - INVITATION_LIFETIME_MS - 1000);
    const { token } = await invite(uniqueEmail(), created);

    expect(await findUsableInvitation(client, token)).toBeNull();
    await expect(acceptInvitation(client, token, 'a long password')).rejects.toThrow(InvitationError);
  });

  it('rejects an email that is already an admin user or already invited, ignoring case', async () => {
    const email = uniqueEmail();
    await client.query(
      `INSERT INTO admin_user (email, password, full_name) VALUES ($1, 'x', 'Existing')`,
      [email]
    );
    await expect(invite(email.toUpperCase())).rejects.toThrow(
      'An admin user with this email already exists'
    );

    const invited = uniqueEmail();
    await invite(invited);
    await expect(invite(` ${invited.toUpperCase()}`)).rejects.toThrow('already been invited');
  });

  it('resend makes a new link and the old one stops working', async () => {
    const created = new Date(Date.now() - INVITATION_LIFETIME_MS - 1000);
    const { invitation, token: oldToken } = await invite(uniqueEmail(), created);

    const renewed = await renewInvitation(client, invitation.uuid);

    expect(renewed!.token).not.toBe(oldToken);
    expect(await findUsableInvitation(client, oldToken)).toBeNull();
    expect((await findUsableInvitation(client, renewed!.token))?.uuid).toBe(invitation.uuid);
  });

  it('a revoked invitation cannot be accepted', async () => {
    const { invitation, token } = await invite();

    expect(await revokeInvitation(client, invitation.uuid)).toBe(true);
    expect(await revokeInvitation(client, invitation.uuid)).toBe(false);
    await expect(acceptInvitation(client, token, 'a long password')).rejects.toThrow(InvitationError);
  });

  it('ignores ids that are not uuids', async () => {
    expect(await revokeInvitation(client, 'not-a-uuid')).toBe(false);
    expect(await renewInvitation(client, '1; DROP TABLE x')).toBeNull();
  });
});
