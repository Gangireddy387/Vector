/*
 * Attendance and timesheets end to end: punching, corrections approved by a team lead, HR corrections and settings,
 * month close, the payroll summary and CSV, and the weekly timesheet submit / review cycle.
 * Run with `npm run test:integration`. Everything here is created by the test itself.
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { apiClient, startIsolatedServer } from './helpers/isolated-server.js';

const stamp = Date.now().toString(36);
const PASSWORD = 'correct-horse-battery';
const ADMIN = { email: `root-hr-${stamp}@example.test`, password: 'super-admin-password-123' };

let server;
let call;
let owner;
let lead;
let worker;
let outsider;

const today = new Date().toISOString().slice(0, 10);
const addDays = (date, days) => {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
};
const dayIndex = (date) => (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
const weekStart = addDays(today, -dayIndex(today));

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
    name: 'HR Owner',
    email: `owner-hr-${stamp}@example.test`,
    password: PASSWORD,
    organizationName: 'HR Org',
    organizationSlug: `hr-${stamp}`,
  });
  assert.equal(registered.status, 201, JSON.stringify(registered.body));
  owner = { token: registered.body.token, organizationId: registered.body.organization.id, user: registered.body.user };

  const root = (await call('POST', '/auth/login', ADMIN)).body.token;
  assert.equal((await call('POST', `/super-admin/organizations/${owner.organizationId}/approve`, null, root)).status, 200);
  assert.equal(
    (await call('PUT', `/super-admin/organizations/${owner.organizationId}/features`, { features: { emailInvitations: false, attendance: true, timesheets: true } }, root)).status,
    200,
  );

  lead = await invite(`lead-hr-${stamp}@example.test`);
  worker = await invite(`worker-hr-${stamp}@example.test`);
  outsider = await invite(`outsider-hr-${stamp}@example.test`);

  // Engineering > Platform, led by `lead`, with `worker` on it. `outsider` is on no team.
  const department = (await asOwner('POST', '/departments', { name: 'Engineering', headId: owner.user.id })).body.departments.find((item) => item.name === 'Engineering');
  const team = await asOwner('POST', `/departments/${department.id}/teams`, { name: 'Platform', leadId: lead.user.id, memberIds: [lead.user.id, worker.user.id] });
  assert.equal(team.status, 201, JSON.stringify(team.body));
});

after(async () => {
  await server?.stop();
});

const asOwner = (method, url, body) => call(method, url, body, owner.token, owner.organizationId);
const asLead = (method, url, body) => call(method, url, body, lead.token, owner.organizationId);
const asWorker = (method, url, body) => call(method, url, body, worker.token, owner.organizationId);
const asOutsider = (method, url, body) => call(method, url, body, outsider.token, owner.organizationId);

describe('who can do what', () => {
  it('gives admins HR tools, leads review access, and everyone else neither', async () => {
    assert.deepEqual((await asOwner('GET', '/hr/access')).body, { hr: true, admin: true, reviewer: true });
    assert.deepEqual((await asLead('GET', '/hr/access')).body, { hr: false, admin: false, reviewer: true });
    assert.deepEqual((await asWorker('GET', '/hr/access')).body, { hr: false, admin: false, reviewer: false });
  });

  it('keeps HR actions away from members', async () => {
    assert.equal((await asWorker('PUT', '/attendance/settings', { graceMinutes: 5 })).status, 403);
    assert.equal((await asLead('GET', `/attendance/payroll-summary?month=${today.slice(0, 7)}`)).status, 403);
    assert.equal((await asWorker('GET', '/attendance/periods?year=2026')).status, 403);
  });
});

describe('settings and holidays', () => {
  it('lets HR change the rules and rejects a half day longer than a full day', async () => {
    const saved = await asOwner('PUT', '/attendance/settings', { graceMinutes: 10, timesheetsRequired: true, timesheetMissedAction: 'flag' });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(saved.body.settings.graceMinutes, 10);
    assert.equal((await asWorker('GET', '/attendance/settings')).body.settings.timesheetsRequired, true);
    assert.equal((await asOwner('PUT', '/attendance/settings', { halfDayMinutes: 600, fullDayMinutes: 480 })).status, 400);
  });

  it('adds, lists and removes holidays, one per date', async () => {
    const year = today.slice(0, 4);
    const date = `${year}-01-26`;
    const created = await asOwner('POST', '/attendance/holidays', { date, name: 'Republic Day' });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal((await asOwner('POST', '/attendance/holidays', { date, name: 'Duplicate' })).status, 409);
    assert.equal((await asWorker('POST', '/attendance/holidays', { date: `${year}-02-02`, name: 'Nope' })).status, 403);
    const listed = await asWorker('GET', `/attendance/holidays?year=${year}`);
    assert.ok(listed.body.holidays.some((holiday) => holiday.name === 'Republic Day'));
    assert.equal((await asOwner('DELETE', `/attendance/holidays/${created.body.holiday.id}`)).status, 204);
  });
});

describe('daily attendance', () => {
  it('checks in and out once a day', async () => {
    assert.equal((await asWorker('GET', '/attendance/today')).body.punchedIn, false);
    assert.equal((await asWorker('POST', '/attendance/punch-in', {})).status, 201);
    assert.equal((await asWorker('POST', '/attendance/punch-in', {})).status, 409);
    assert.equal((await asWorker('GET', '/attendance/today')).body.punchedIn, true);
    const out = await asWorker('POST', '/attendance/punch-out');
    assert.equal(out.status, 200, JSON.stringify(out.body));
    assert.ok(out.body.record.status, 'the day has an outcome once checked out');
    assert.equal((await asWorker('POST', '/attendance/punch-out')).status, 409);
    assert.equal((await asWorker('POST', '/attendance/punch-in', {})).status, 409, 'one record per day');
  });

  it('shows the person their own month and keeps others’ months private', async () => {
    const mine = await asWorker('GET', `/attendance/calendar?month=${today.slice(0, 7)}`);
    assert.equal(mine.status, 200, JSON.stringify(mine.body));
    assert.ok(mine.body.days.find((day) => day.date === today).record);
    assert.equal(typeof mine.body.timeZone, 'string');
    assert.equal((await asOutsider('GET', `/attendance/calendar?month=${today.slice(0, 7)}&userId=${worker.user.id}`)).status, 403);
    assert.equal((await asLead('GET', `/attendance/calendar?month=${today.slice(0, 7)}&userId=${worker.user.id}`)).status, 200);
  });

  it('shows leads only their team in the register, and HR everyone', async () => {
    const team = await asLead('GET', `/attendance/daily?date=${today}`);
    assert.equal(team.status, 200, JSON.stringify(team.body));
    assert.deepEqual(team.body.rows.map((row) => row.user.id), [worker.user.id]);
    assert.equal(typeof team.body.rows[0].timeZone, 'string');
    const all = await asOwner('GET', `/attendance/daily?date=${today}`);
    assert.ok(all.body.rows.length >= 4);
    assert.equal((await asWorker('GET', `/attendance/daily?date=${today}`)).body.rows.length, 0);
  });
});

describe('corrections', () => {
  let requestId;

  it('lets a person ask, but not for a day before they joined or a future time', async () => {
    assert.equal((await asWorker('POST', '/attendance/regularizations', { workDate: addDays(today, -400), checkIn: '09:00', checkOut: '18:00', reason: 'Forgot to check in' })).status, 400);
    assert.equal((await asWorker('POST', '/attendance/regularizations', { workDate: addDays(today, 1), checkIn: '09:00', checkOut: '18:00', reason: 'Forgot to check in' })).status, 400);
    assert.equal((await asWorker('POST', '/attendance/regularizations', { workDate: today, checkIn: '09:00', checkOut: '18:00', reason: 'ab' })).status, 400);

    // 00:00 to 00:01 today is never in the future.
    const created = await asWorker('POST', '/attendance/regularizations', { workDate: today, checkIn: '00:00', checkOut: '00:01', reason: 'Forgot to check in properly' });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    requestId = created.body.regularization.id;
    assert.equal((await asWorker('POST', '/attendance/regularizations', { workDate: today, checkIn: '00:00', checkOut: '00:01', reason: 'Asking twice here' })).status, 409);
  });

  it('is blocked from approving their own request or someone else’s team', async () => {
    assert.equal((await asWorker('POST', `/attendance/regularizations/${requestId}/approve`)).status, 403);
    assert.equal((await asOutsider('POST', `/attendance/regularizations/${requestId}/approve`)).status, 403);
    assert.equal((await asOutsider('GET', '/attendance/regularizations?view=team')).body.regularizations.length, 0);
  });

  it('is approved by the team lead and changes the record', async () => {
    const queue = await asLead('GET', '/attendance/regularizations?view=team&status=pending');
    assert.ok(queue.body.regularizations.some((item) => item.id === requestId));
    const approved = await asLead('POST', `/attendance/regularizations/${requestId}/approve`);
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    assert.equal(approved.body.record.source, 'regularized');
    assert.equal((await asLead('POST', `/attendance/regularizations/${requestId}/approve`)).status, 409, 'decided once');
  });
});

describe('leave', () => {
  const nextWeekday = (from, offset = 1) => {
    let date = addDays(from, offset);
    while ([0, 6].includes(new Date(`${date}T12:00:00Z`).getUTCDay())) date = addDays(date, 1);
    return date;
  };
  let leaveId;
  let leaveDate;

  it('lets a person ask for leave, but not for overlapping days or more than the balance', async () => {
    leaveDate = nextWeekday(today, 3);
    const preview = await asWorker('GET', `/attendance/leave/preview?startDate=${leaveDate}&endDate=${leaveDate}&type=paid`);
    assert.equal(preview.status, 200, JSON.stringify(preview.body));
    assert.equal(preview.body.days, 1);
    assert.equal(preview.body.balance.remaining, 18);

    const created = await asWorker('POST', '/attendance/leave', { startDate: leaveDate, endDate: leaveDate, type: 'paid', reason: 'Family event' });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    leaveId = created.body.leave.id;
    assert.equal(created.body.leave.days, 1);
    assert.equal((await asWorker('POST', '/attendance/leave', { startDate: leaveDate, endDate: leaveDate, type: 'paid', reason: 'Asking twice here' })).status, 409);
    assert.equal((await asWorker('GET', `/attendance/leave/balance?year=${leaveDate.slice(0, 4)}`)).body.balance.remaining, 17);

    assert.equal((await asOwner('PUT', '/attendance/settings', { annualPaidLeaveDays: 0 })).status, 200);
    const other = nextWeekday(leaveDate, 1);
    assert.equal((await asWorker('POST', '/attendance/leave', { startDate: other, endDate: other, type: 'paid', reason: 'No balance left' })).status, 400);
    assert.equal((await asOwner('PUT', '/attendance/settings', { annualPaidLeaveDays: 18 })).status, 200);
  });

  it('is approved by the team lead and marks the day as leave', async () => {
    assert.equal((await asWorker('POST', `/attendance/leave/${leaveId}/approve`)).status, 403);
    const ownerDate = nextWeekday(leaveDate, 2);
    const own = await asOwner('POST', '/attendance/leave', { startDate: ownerDate, endDate: ownerDate, type: 'unpaid', reason: 'Personal day away' });
    assert.equal(own.status, 201, JSON.stringify(own.body));
    assert.equal((await asOwner('POST', `/attendance/leave/${own.body.leave.id}/approve`)).status, 200);
    assert.equal((await asOutsider('POST', `/attendance/leave/${leaveId}/approve`)).status, 403);
    const approved = await asLead('POST', `/attendance/leave/${leaveId}/approve`);
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    assert.equal(approved.body.leave.status, 'approved');
    const month = leaveDate.slice(0, 7);
    const calendar = await asWorker('GET', `/attendance/calendar?month=${month}`);
    assert.equal(calendar.body.days.find((day) => day.date === leaveDate).status, 'leave');
    const away = await asLead('GET', `/attendance/leave/away?from=${leaveDate}&to=${leaveDate}`);
    assert.ok(away.body.away.some((item) => item.id === leaveId));
  });

  it('lets the person cancel leave that has not started, which frees the day and the balance', async () => {
    const cancelled = await asWorker('POST', `/attendance/leave/${leaveId}/cancel`);
    assert.equal(cancelled.status, 200, JSON.stringify(cancelled.body));
    assert.equal(cancelled.body.leave.status, 'cancelled');
    const calendar = await asWorker('GET', `/attendance/calendar?month=${leaveDate.slice(0, 7)}`);
    assert.notEqual(calendar.body.days.find((day) => day.date === leaveDate).status, 'leave');
    assert.equal((await asWorker('GET', `/attendance/leave/balance?year=${leaveDate.slice(0, 4)}`)).body.balance.remaining, 18);
  });
});

describe('HR corrections', () => {
  it('lets HR mark a day with a reason, and nobody else', async () => {
    const body = { userId: worker.user.id, workDate: today, status: 'unpaid_leave', note: 'Approved leave without pay' };
    assert.equal((await asLead('PUT', '/attendance/records', body)).status, 403);
    assert.equal((await asOwner('PUT', '/attendance/records', { ...body, note: 'x' })).status, 400);
    assert.equal((await asOwner('PUT', '/attendance/records', { ...body, workDate: addDays(today, 1) })).status, 400, 'no future days');
    const saved = await asOwner('PUT', '/attendance/records', body);
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(saved.body.record.status, 'unpaid_leave');
    assert.equal(saved.body.record.source, 'manual');
  });
});

describe('payroll summary and month close', () => {
  it('summarizes each person for payroll, with loss of pay, and exports CSV', async () => {
    const month = today.slice(0, 7);
    const summary = await asOwner('GET', `/attendance/payroll-summary?month=${month}`);
    assert.equal(summary.status, 200, JSON.stringify(summary.body));
    const row = summary.body.summary.rows.find((item) => item.user.id === worker.user.id);
    assert.ok(row);
    assert.equal(row.unpaidLeave, 1);
    assert.equal(row.lopDays, 1);
    assert.equal(row.payableDays, row.employedDays - 1);

    const csv = await asOwner('GET', `/attendance/payroll-summary?month=${month}&format=csv`);
    assert.equal(csv.status, 200);
    assert.match(csv.body, /Employee,Email,Employed days/);
    assert.match(csv.body, new RegExp(`worker-hr-${stamp}@example.test`));
  });

  it('only closes a month that has ended, and lists the year', async () => {
    const year = Number(today.slice(0, 4));
    const month = Number(today.slice(5, 7));
    assert.equal((await asOwner('POST', `/attendance/periods/${year}/${month}/close`)).status, 409);
    const periods = await asOwner('GET', `/attendance/periods?year=${year}`);
    assert.equal(periods.body.periods.length, 12);
    assert.equal(periods.body.periods[month - 1].closed, false);
    // Close and reopen a finished month.
    const past = month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
    const closed = await asOwner('POST', `/attendance/periods/${past.year}/${past.month}/close`);
    assert.equal(closed.status, 200, JSON.stringify(closed.body));
    assert.equal((await asOwner('POST', `/attendance/periods/${past.year}/${past.month}/close`)).status, 409, 'already closed');
    assert.equal((await asOwner('POST', `/attendance/periods/${past.year}/${past.month}/reopen`)).status, 200);
    assert.equal((await asOwner('POST', `/attendance/periods/${past.year}/${past.month}/reopen`)).status, 404);
  });
});

describe('timesheets', () => {
  const entry = (extra = {}) => ({ day: dayIndex(today), project: 'Website launch', activity: 'Build', minutes: 240, ...extra });
  let sheetId;

  it('opens a week with the day context and refuses bad weeks', async () => {
    const week = await asWorker('GET', `/timesheets/week?weekStart=${weekStart}`);
    assert.equal(week.status, 200, JSON.stringify(week.body));
    assert.equal(week.body.canEdit, true);
    assert.equal(week.body.days.length, 7);
    assert.equal((await asWorker('GET', `/timesheets/week?weekStart=${addDays(weekStart, 1)}`)).status, 400, 'must be a Monday');
    assert.equal((await asWorker('GET', `/timesheets/week?weekStart=${addDays(weekStart, 14)}`)).status, 400, 'no future weeks');
  });

  it('validates entries', async () => {
    const save = (entries) => asWorker('PUT', '/timesheets/week', { weekStart, entries });
    assert.equal((await save([entry({ project: ' ' })])).status, 400);
    assert.equal((await save([entry({ minutes: 0 })])).status, 400);
    assert.equal((await save([entry({ start: '09:00', end: '11:00', minutes: undefined }), entry({ start: '10:00', end: '12:00', minutes: undefined })])).status, 400);
    if (dayIndex(today) < 6) assert.equal((await save([entry({ day: dayIndex(today) + 1 })])).status, 400, 'no time on future days');
  });

  it('saves a draft, then submits it for review', async () => {
    const draft = await asWorker('PUT', '/timesheets/week', { weekStart, entries: [entry()], note: 'Busy week' });
    assert.equal(draft.status, 200, JSON.stringify(draft.body));
    assert.equal(draft.body.timesheet.status, 'draft');
    assert.equal(draft.body.timesheet.totalMinutes, 240);
    assert.equal((await asLead('GET', '/timesheets?view=team')).body.timesheets.length, 0, 'drafts stay private');

    const submitted = await asWorker('POST', '/timesheets/week/submit', { weekStart, entries: [entry()] });
    assert.equal(submitted.status, 200, JSON.stringify(submitted.body));
    assert.equal(submitted.body.timesheet.status, 'submitted');
    sheetId = submitted.body.timesheet.id;
    assert.equal((await asWorker('PUT', '/timesheets/week', { weekStart, entries: [entry()] })).status, 409, 'withdraw before editing');
  });

  it('lets only the team lead or HR review it, and sends it back with a reason', async () => {
    assert.equal((await asWorker('POST', `/timesheets/${sheetId}/approve`)).status, 403);
    assert.equal((await asOutsider('POST', `/timesheets/${sheetId}/approve`)).status, 403);
    assert.equal((await asOutsider('GET', `/timesheets/${sheetId}`)).status, 404);
    assert.equal((await asLead('POST', `/timesheets/${sheetId}/reject`, {})).status, 400, 'a reason is required');
    const board = await asLead('GET', `/timesheets/board?weekStart=${weekStart}`);
    assert.equal(board.body.rows.find((row) => row.user.id === worker.user.id).status, 'submitted');

    const rejected = await asLead('POST', `/timesheets/${sheetId}/reject`, { note: 'Please add the activity' });
    assert.equal(rejected.status, 200, JSON.stringify(rejected.body));
    assert.equal(rejected.body.timesheet.status, 'rejected');
    assert.equal((await asWorker('GET', `/timesheets/week?weekStart=${weekStart}`)).body.canEdit, true);
  });

  it('is fixed, resubmitted and approved', async () => {
    const resubmitted = await asWorker('POST', '/timesheets/week/submit', { weekStart, entries: [entry({ activity: 'Build and test' })] });
    assert.equal(resubmitted.status, 200, JSON.stringify(resubmitted.body));
    assert.equal(resubmitted.body.timesheet.reviewNote, null);
    const approved = await asLead('POST', `/timesheets/${sheetId}/approve`);
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    assert.equal(approved.body.timesheet.status, 'approved');
    assert.equal((await asWorker('POST', `/timesheets/${sheetId}/withdraw`)).status, 409);
    assert.equal((await asWorker('PUT', '/timesheets/week', { weekStart, entries: [entry()] })).status, 409, 'approved is final');
  });

  it('adds approved hours to the payroll summary', async () => {
    const summary = await asOwner('GET', `/attendance/payroll-summary?month=${today.slice(0, 7)}`);
    const row = summary.body.summary.rows.find((item) => item.user.id === worker.user.id);
    assert.equal(row.timesheetApprovedHours, 4);
  });

  it('reminds people who have not submitted', async () => {
    const reminded = await asOwner('POST', '/timesheets/remind', { weekStart });
    assert.equal(reminded.status, 200, JSON.stringify(reminded.body));
    assert.ok(reminded.body.reminded >= 1);
  });
});
