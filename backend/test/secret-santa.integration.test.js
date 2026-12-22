/*
 * Secret Santa: team draw, shuffle, release, member privacy, confirmation log, close.
 * Run with `npm run test:integration`. Everything here is created by the test itself.
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { apiClient, startIsolatedServer } from './helpers/isolated-server.js';

const stamp = Date.now().toString(36);
const PASSWORD = 'correct-horse-battery';
const ADMIN = { email: `root-santa-${stamp}@example.test`, password: 'super-admin-password-123' };

let server;
let call;
let owner;
let members = [];
let teamId;

async function invite(email) {
  const invited = await call('POST', '/workspace/invitations', { email, role: 'member' }, owner.token, owner.organizationId);
  assert.equal(invited.status, 201, JSON.stringify(invited.body));
  const token = new URL(invited.body.member.inviteLink).searchParams.get('token');
  const accepted = await call('POST', '/auth/accept-invite/quick', { token });
  assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
  return { token: accepted.body.token, user: accepted.body.user };
}

before(async () => {
  server = await startIsolatedServer({ env: { SUPER_ADMIN_EMAIL: ADMIN.email, SUPER_ADMIN_PASSWORD: ADMIN.password } });
  call = apiClient(server.api);

  const registered = await call('POST', '/auth/register', {
    name: 'Santa Owner',
    email: `owner-santa-${stamp}@example.test`,
    password: PASSWORD,
    organizationName: 'Santa Org',
    organizationSlug: `santa-${stamp}`,
  });
  assert.equal(registered.status, 201, JSON.stringify(registered.body));
  owner = { token: registered.body.token, organizationId: registered.body.organization.id, user: registered.body.user };

  const root = (await call('POST', '/auth/login', ADMIN)).body.token;
  assert.equal((await call('POST', `/super-admin/organizations/${owner.organizationId}/approve`, null, root)).status, 200);
  assert.equal(
    (await call('PUT', `/super-admin/organizations/${owner.organizationId}/features`, { features: { emailInvitations: false } }, root)).status,
    200,
  );

  members = [await invite(`ada-santa-${stamp}@example.test`), await invite(`bea-santa-${stamp}@example.test`)];

  const department = await call('POST', '/departments', { name: 'Celebrations' }, owner.token, owner.organizationId);
  assert.equal(department.status, 201, JSON.stringify(department.body));
  const departmentId = department.body.departments.find((item) => item.name === 'Celebrations').id;
  const team = await call(
    'POST',
    `/departments/${departmentId}/teams`,
    { name: 'Party', memberIds: [owner.user.id, members[0].user.id, members[1].user.id] },
    owner.token,
    owner.organizationId,
  );
  assert.equal(team.status, 201, JSON.stringify(team.body));
  teamId = team.body.departments.flatMap((item) => item.teams).find((item) => item.name === 'Party').id;
});

after(async () => {
  await server?.stop();
});

const asOwner = (method, url, body) => call(method, url, body, owner.token, owner.organizationId);
const asMember = (method, url, body) => call(method, url, body, members[0].token, owner.organizationId);

describe('secret santa', () => {
  let drawId;

  it('lists the team for an admin and blocks members from running a draw', async () => {
    const overview = await asOwner('GET', '/secret-santa/admin');
    assert.equal(overview.status, 200, JSON.stringify(overview.body));
    const team = overview.body.teams.find((item) => item.id === teamId);
    assert.ok(team);
    assert.equal(team.eligibleCount, 3);

    const blocked = await asMember('POST', '/secret-santa/draws', { teamId });
    assert.equal(blocked.status, 403);
    const hidden = await asMember('GET', '/secret-santa/admin');
    assert.equal(hidden.status, 403);
  });

  it('creates one open draw and keeps assignments hidden until release', async () => {
    const created = await asOwner('POST', '/secret-santa/draws', { teamId });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    drawId = created.body.id;
    assert.equal(created.body.status, 'draft');
    assert.equal(created.body.participants.length, 3);
    assert.ok(created.body.participants.every((row) => row.assigned === undefined));

    const again = await asOwner('POST', '/secret-santa/draws', { teamId });
    assert.equal(again.status, 409);

    const before = await asMember('GET', '/secret-santa/me');
    assert.equal(before.status, 200, JSON.stringify(before.body));
    assert.equal(before.body.draws.length, 0);

    const peek = await asMember('GET', `/secret-santa/draws/${drawId}`);
    assert.equal(peek.status, 403);
  });

  it('lets members see a sealed draw, and blocks release until shuffle plus the admin choice', async () => {
    const early = await asOwner('POST', `/secret-santa/draws/${drawId}/send`, { sendEmail: true });
    assert.equal(early.status, 400);

    const shuffled = await asOwner('POST', `/secret-santa/draws/${drawId}/shuffle`);
    assert.equal(shuffled.status, 200, JSON.stringify(shuffled.body));
    assert.equal(shuffled.body.status, 'shuffled');
    assert.ok(shuffled.body.participants.every((row) => row.assigned === undefined));

    const sealed = await asMember('GET', '/secret-santa/me');
    assert.equal(sealed.status, 200, JSON.stringify(sealed.body));
    assert.equal(sealed.body.draws.length, 1);
    assert.equal(sealed.body.draws[0].status, 'shuffled');
    assert.equal(sealed.body.draws[0].giftFor, null);

    const missingChoice = await asOwner('POST', `/secret-santa/draws/${drawId}/send`);
    assert.equal(missingChoice.status, 400);

    const released = await asOwner('POST', `/secret-santa/draws/${drawId}/send`, { sendEmail: true });
    assert.equal(released.status, 200, JSON.stringify(released.body));
    assert.equal(released.body.status, 'sent');
    assert.equal(released.body.emailMembers, true);
    assert.ok(released.body.participants.every((row) => row.assigned === undefined));
    assert.ok(released.body.participants.every((row) => row.confirmedAt === null));
    assert.ok(released.body.participants.every((row) => row.emailStatus === 'sent'));
  });

  it('shows each member only their own assignment after release, and records confirmation', async () => {
    const people = [owner, members[0], members[1]];
    const gifts = [];
    for (const person of people) {
      const mine = await call('GET', '/secret-santa/me', null, person.token, owner.organizationId);
      assert.equal(mine.status, 200, JSON.stringify(mine.body));
      assert.equal(mine.body.draws.length, 1);
      assert.equal(mine.body.draws[0].id, drawId);
      assert.ok(mine.body.draws[0].giftFor?.id);
      assert.equal(mine.body.draws[0].confirmedAt, null);
      assert.notEqual(mine.body.draws[0].giftFor.id, person.user.id);
      assert.equal(Object.keys(mine.body.draws[0]).includes('participants'), false);
      gifts.push(mine.body.draws[0].giftFor.id);
    }
    assert.equal(new Set(gifts).size, 3);

    const blocked = await asOwner('POST', `/secret-santa/draws/${drawId}/confirm`);
    assert.equal(blocked.status, 200, JSON.stringify(blocked.body));
    assert.ok(blocked.body.confirmedAt);
    assert.ok(blocked.body.giftFor?.id);

    const adminView = await asOwner('GET', `/secret-santa/draws/${drawId}`);
    assert.equal(adminView.status, 200, JSON.stringify(adminView.body));
    assert.ok(adminView.body.participants.every((row) => row.assigned === undefined));
    const ownerRow = adminView.body.participants.find((row) => row.user?.id === owner.user.id);
    assert.ok(ownerRow.confirmedAt);
    assert.ok(adminView.body.participants.some((row) => !row.confirmedAt));

    const memberConfirm = await asMember('POST', `/secret-santa/draws/${drawId}/confirm`);
    assert.equal(memberConfirm.status, 200, JSON.stringify(memberConfirm.body));

    const inbox = await asMember('GET', '/notifications');
    assert.equal(inbox.status, 200, JSON.stringify(inbox.body));
    const notes = inbox.body.notifications ?? inbox.body.items ?? inbox.body;
    assert.ok(Array.isArray(notes));
    assert.ok(notes.some((item) => item.type === 'secret_santa'));
  });

  it('closes the released draw, then can release the next one without email', async () => {
    const closed = await asOwner('POST', `/secret-santa/draws/${drawId}/close`);
    assert.equal(closed.status, 200, JSON.stringify(closed.body));
    assert.equal(closed.body.status, 'closed');

    const still = await asMember('GET', '/secret-santa/me');
    assert.equal(still.body.draws[0].status, 'closed');

    const overview = await asOwner('GET', '/secret-santa/admin');
    const team = overview.body.teams.find((item) => item.id === teamId);
    assert.equal(team.lastClosedDraw.id, drawId);
    assert.equal(team.history[0].id, drawId);

    const memberRemove = await asMember('DELETE', `/secret-santa/draws/${drawId}`);
    assert.equal(memberRemove.status, 403);

    const next = await asOwner('POST', '/secret-santa/draws', { teamId });
    assert.equal(next.status, 201, JSON.stringify(next.body));
    assert.equal(next.body.status, 'draft');
    const nextId = next.body.id;

    assert.equal((await asOwner('POST', `/secret-santa/draws/${nextId}/shuffle`)).status, 200);
    const released = await asOwner('POST', `/secret-santa/draws/${nextId}/send`, { sendEmail: false });
    assert.equal(released.status, 200, JSON.stringify(released.body));
    assert.equal(released.body.emailMembers, false);
    assert.ok(released.body.participants.every((row) => row.emailStatus === 'skipped'));

    const mine = await asMember('GET', '/secret-santa/me');
    const current = mine.body.draws.find((item) => item.id === nextId);
    assert.ok(current?.giftFor?.id);
    assert.equal(current.confirmedAt, null);

    const emailed = await asOwner('POST', `/secret-santa/draws/${nextId}/resend`);
    assert.equal(emailed.status, 200, JSON.stringify(emailed.body));
    assert.ok(emailed.body.participants.every((row) => row.emailStatus === 'sent'));

    const openRemove = await asOwner('DELETE', `/secret-santa/draws/${nextId}`);
    assert.equal(openRemove.status, 400);

    const removed = await asOwner('DELETE', `/secret-santa/draws/${drawId}`);
    assert.equal(removed.status, 200, JSON.stringify(removed.body));
    assert.equal(removed.body.id, drawId);

    const gone = await asOwner('GET', `/secret-santa/draws/${drawId}`);
    assert.equal(gone.status, 404);

    const after = await asOwner('GET', '/secret-santa/admin');
    const afterTeam = after.body.teams.find((item) => item.id === teamId);
    assert.equal(afterTeam.history.length, 0);
    assert.equal(afterTeam.lastClosedDraw, null);

    const mineAfter = await asMember('GET', '/secret-santa/me');
    assert.equal(mineAfter.body.draws.some((item) => item.id === drawId), false);
  });
});
