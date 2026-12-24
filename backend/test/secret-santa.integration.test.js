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

  it('keeps Secret Santa yearly, hides the member menu until the draw time, and puts the draw on the calendar', async () => {
    const before = await asMember('GET', '/secret-santa/season');
    assert.equal(before.status, 200, JSON.stringify(before.body));
    assert.equal(before.body.menuVisible, false);
    assert.equal(before.body.season, null);

    const blocked = await asOwner('POST', '/secret-santa/draws', { teamId });
    assert.equal(blocked.status, 400);

    const memberSchedule = await asMember('PUT', '/secret-santa/schedule', { date: '2026-12-24', time: '10:00', sendEmail: false });
    assert.equal(memberSchedule.status, 403);

    const missingChoice = await asOwner('PUT', '/secret-santa/schedule', { date: '2026-12-24', time: '10:00' });
    assert.equal(missingChoice.status, 400);

    const soon = new Date(Date.now() + 2 * 60 * 60 * 1000);
    const futureDate = soon.toISOString().slice(0, 10);
    const futureTime = soon.toISOString().slice(11, 16);
    const later = await asOwner('PUT', '/secret-santa/schedule', { date: futureDate, time: futureTime, sendEmail: false });
    assert.equal(later.status, 200, JSON.stringify(later.body));
    assert.equal(later.body.menuVisible, true);
    assert.equal(later.body.drawOpen, false);
    assert.equal(later.body.season.emailMembers, false);

    const memberWaiting = await asMember('GET', '/secret-santa/season');
    assert.equal(memberWaiting.status, 200, JSON.stringify(memberWaiting.body));
    assert.equal(memberWaiting.body.menuVisible, false);
    assert.equal(memberWaiting.body.drawOpen, false);
    assert.equal(memberWaiting.body.season.date, futureDate);

    const calendar = await asMember('GET', `/calendar/events?from=${futureDate}&to=${futureDate}`);
    if (calendar.status === 200) {
      assert.ok(calendar.body.events.some((event) => event.secretSantaSeasonId && event.title === 'Secret Santa draw'));
      const linked = calendar.body.events.find((event) => event.secretSantaSeasonId);
      const edit = await asMember('PATCH', `/calendar/events/${linked.id}`, { title: 'Changed' });
      assert.equal(edit.status, 400);
    } else {
      assert.equal(calendar.status, 403);
    }

    const past = new Date(Date.now() - 60 * 60 * 1000);
    const scheduled = await asOwner('PUT', '/secret-santa/schedule', {
      date: past.toISOString().slice(0, 10),
      time: past.toISOString().slice(11, 16),
      sendEmail: true,
    });
    assert.equal(scheduled.status, 200, JSON.stringify(scheduled.body));
    assert.equal(scheduled.body.drawOpen, true);
    assert.equal(scheduled.body.season.emailMembers, true);

    const memberOpen = await asMember('GET', '/secret-santa/season');
    assert.equal(memberOpen.body.menuVisible, true);
    assert.equal(memberOpen.body.drawOpen, true);
  });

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

  it('releases the draw at the scheduled time and keeps assignments hidden from the admin', async () => {
    const overview = await asOwner('GET', '/secret-santa/admin');
    assert.equal(overview.status, 200, JSON.stringify(overview.body));
    const team = overview.body.teams.find((item) => item.id === teamId);
    assert.ok(team.openDraw);
    drawId = team.openDraw.id;

    const created = await asOwner('GET', `/secret-santa/draws/${drawId}`);
    assert.equal(created.status, 200, JSON.stringify(created.body));
    assert.equal(created.body.status, 'sent');
    assert.equal(created.body.emailMembers, true);
    assert.equal(created.body.participants.length, 3);
    assert.ok(created.body.participants.every((row) => row.assigned === undefined));
    assert.ok(created.body.participants.every((row) => row.confirmedAt === null));
    assert.ok(created.body.participants.every((row) => row.emailStatus === 'sent'));

    const again = await asOwner('POST', '/secret-santa/draws', { teamId });
    assert.equal(again.status, 409);

    const releasedAgain = await asOwner('POST', `/secret-santa/draws/${drawId}/send`, { sendEmail: false });
    assert.equal(releasedAgain.status, 400);

    const peek = await asMember('GET', `/secret-santa/draws/${drawId}`);
    assert.equal(peek.status, 403);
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

  it('closes the released draw, removes history, and can end the year while a draw is open', async () => {
    const closed = await asOwner('POST', `/secret-santa/draws/${drawId}/close`);
    assert.equal(closed.status, 200, JSON.stringify(closed.body));
    assert.equal(closed.body.status, 'closed');

    const still = await asMember('GET', '/secret-santa/me');
    assert.ok(still.body.draws.some((item) => item.id === drawId && item.status === 'closed'));

    const overview = await asOwner('GET', '/secret-santa/admin');
    const team = overview.body.teams.find((item) => item.id === teamId);
    assert.equal(team.lastClosedDraw.id, drawId);
    assert.equal(team.history[0].id, drawId);
    assert.ok(team.openDraw);
    const nextId = team.openDraw.id;

    const next = await asOwner('GET', `/secret-santa/draws/${nextId}`);
    assert.equal(next.status, 200, JSON.stringify(next.body));
    assert.equal(next.body.status, 'sent');
    assert.equal(next.body.emailMembers, true);
    assert.ok(next.body.participants.every((row) => row.assigned === undefined));

    const memberRemove = await asMember('DELETE', `/secret-santa/draws/${drawId}`);
    assert.equal(memberRemove.status, 403);

    const mine = await asMember('GET', '/secret-santa/me');
    const current = mine.body.draws.find((item) => item.id === nextId);
    assert.ok(current?.giftFor?.id);
    assert.equal(current.confirmedAt, null);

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
    assert.equal(afterTeam.openDraw.id, nextId);

    const mineAfter = await asMember('GET', '/secret-santa/me');
    assert.equal(mineAfter.body.draws.some((item) => item.id === drawId), false);

    const ended = await asOwner('POST', '/secret-santa/schedule/end');
    assert.equal(ended.status, 200, JSON.stringify(ended.body));
    assert.equal(ended.body.menuVisible, false);
    const hidden = await asMember('GET', '/secret-santa/season');
    assert.equal(hidden.body.menuVisible, false);

    const from = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const to = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const endedCalendar = await asMember('GET', `/calendar/events?from=${from}&to=${to}`);
    if (endedCalendar.status === 200) {
      assert.equal(endedCalendar.body.events.some((event) => event.secretSantaSeasonId), false);
    } else {
      assert.equal(endedCalendar.status, 403);
    }

    const removedDraw = await asOwner('GET', `/secret-santa/draws/${nextId}`);
    assert.equal(removedDraw.status, 404);

    const memberAfter = await asMember('GET', '/secret-santa/me');
    assert.equal(memberAfter.status, 200, JSON.stringify(memberAfter.body));
    assert.equal(memberAfter.body.draws.length, 0);

    const reschedule = await asOwner('PUT', '/secret-santa/schedule', {
      date: new Date().toISOString().slice(0, 10),
      time: '12:00',
      sendEmail: false,
    });
    assert.equal(reschedule.status, 200, JSON.stringify(reschedule.body));
    assert.equal(reschedule.body.menuVisible, true);
    assert.equal(reschedule.body.season.emailMembers, false);
  });
});
