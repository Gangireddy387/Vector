import { Op } from 'sequelize';
import { AttendanceRecord, AttendanceRegularization, Timesheet } from '../../database/models.js';
import { addDaysToDate, localDateTime, zonedTimeToUtc } from '../../shared/utils/timezone.js';
import { mondayOf, weekDates } from '../timesheets/timesheet-rules.js';
import { zoneOf } from './attendance.service.js';

const LAST_WEEK_ATTENDANCE = [
  { day: 0, start: '09:05', end: '18:10', worked: 545, late: 0, status: 'present', workMode: 'office' },
  { day: 1, start: '09:00', end: '18:05', worked: 545, late: 0, status: 'present', workMode: 'remote' },
  { day: 2, start: '09:25', end: '18:30', worked: 545, late: 10, status: 'present', workMode: 'office' },
  { day: 3, start: '09:00', end: '18:00', worked: 540, late: 0, status: 'present', workMode: 'office' },
  { day: 4, start: '09:00', end: '13:30', worked: 270, late: 0, status: 'half_day', workMode: 'remote', note: 'Half day — personal appointment' },
];

const LAST_WEEK_ENTRIES = [
  { day: 0, activity: 'Sprint planning & kickoff', start: '09:30', end: '12:30', minutes: 180, note: 'Reviewed launch milestones' },
  { day: 0, activity: 'Homepage hero layout', start: '13:30', end: '18:00', minutes: 270, note: null },
  { day: 1, activity: 'Pricing page copy & cards', start: '09:30', end: '13:00', minutes: 210, note: null },
  { day: 1, activity: 'Responsive QA on mobile', start: '14:00', end: '18:00', minutes: 240, note: null },
  { day: 2, activity: 'Contact form validation', start: '09:30', end: '13:00', minutes: 210, note: null },
  { day: 2, activity: 'Design review & fixes', start: '14:00', end: '18:00', minutes: 240, note: null },
  { day: 3, activity: 'Analytics & SEO tags', start: '09:30', end: '17:30', minutes: 480, note: null },
  { day: 4, activity: 'Weekly demo & wrap-up', start: '09:30', end: '13:30', minutes: 240, note: 'Half day' },
];

const THIS_WEEK_TEMPLATE = [
  { activity: 'Homepage hero polish', start: '09:30', end: '13:00', minutes: 210, note: null },
  { activity: 'Bug fixes & team sync', start: '14:00', end: '17:30', minutes: 210, note: null },
];

/**
 * Seeds sample attendance records, one pending regularization, and two timesheets (last week approved,
 * this week draft) for the demo user so both Attendance and Timesheets look alive right away.
 * Skips any date/week that already has real data and returns the created IDs so "Wipe & start fresh"
 * removes only these sample records.
 */
export async function seedSampleHrData({ user, organizationId, projectId, projectName, now = new Date() }) {
  const created = { attendanceRecordIds: [], regularizationIds: [], timesheetIds: [] };
  if (!user?.id || !organizationId) return created;

  const tz = zoneOf(user);
  const today = localDateTime(tz, now).date;
  const thisMonday = mondayOf(today);
  const lastMonday = addDaysToDate(thisMonday, -7);
  const lastDates = weekDates(lastMonday);
  const thisDates = weekDates(thisMonday);

  // 1. Attendance records (last week Mon–Fri + this week Mon..yesterday; leave today open so they can try Punch In).
  const candidateRecords = [
    ...LAST_WEEK_ATTENDANCE.map((row) => ({ ...row, workDate: lastDates[row.day] })),
    ...thisDates
      .slice(0, 5)
      .filter((workDate) => workDate < today)
      .map((workDate, idx) => ({
        workDate,
        start: '09:00',
        end: '18:05',
        worked: 545,
        late: 0,
        status: 'present',
        workMode: idx % 2 === 1 ? 'remote' : 'office',
        note: null,
      })),
  ];

  const existingRecords = await AttendanceRecord.findAll({
    where: { userId: user.id, workDate: { [Op.in]: candidateRecords.map((r) => r.workDate) } },
    attributes: ['workDate'],
  });
  const takenDates = new Set(existingRecords.map((r) => r.workDate));

  for (const row of candidateRecords) {
    if (takenDates.has(row.workDate)) continue;
    const record = await AttendanceRecord.create({
      organizationId,
      userId: user.id,
      workDate: row.workDate,
      checkInAt: zonedTimeToUtc(row.workDate, row.start, tz),
      checkOutAt: zonedTimeToUtc(row.workDate, row.end, tz),
      workedMinutes: row.worked,
      lateMinutes: row.late,
      overtimeMinutes: 0,
      status: row.status,
      source: 'web',
      workMode: row.workMode,
      note: row.note ?? null,
    });
    created.attendanceRecordIds.push(record.id);
  }

  // 2. One pending regularization request so they can see how corrections work.
  const regDate = lastDates[4];
  const reg = await AttendanceRegularization.create({
    organizationId,
    userId: user.id,
    workDate: regDate,
    checkInAt: zonedTimeToUtc(regDate, '09:00', tz),
    checkOutAt: zonedTimeToUtc(regDate, '18:00', tz),
    reason: 'Sample request — worked late on the website launch demo and forgot to punch out.',
    status: 'pending',
  });
  created.regularizationIds.push(reg.id);

  // 3. Timesheets: last week (approved) + this week (draft), skipping any week that already exists.
  const existingSheets = await Timesheet.findAll({
    where: { userId: user.id, weekStart: { [Op.in]: [lastMonday, thisMonday] } },
    attributes: ['weekStart'],
  });
  const takenWeeks = new Set(existingSheets.map((s) => s.weekStart));

  if (!takenWeeks.has(lastMonday)) {
    const entries = LAST_WEEK_ENTRIES.map((e) => ({ ...e, projectId, project: projectName }));
    const totalMinutes = entries.reduce((sum, e) => sum + e.minutes, 0);
    const submittedAt = zonedTimeToUtc(lastDates[4], '18:00', tz);
    const reviewedAt = zonedTimeToUtc(thisMonday, '10:00', tz);
    const sheet = await Timesheet.create({
      organizationId,
      userId: user.id,
      weekStart: lastMonday,
      status: 'approved',
      entries,
      totalMinutes,
      note: 'Sample approved timesheet for last week.',
      submittedAt,
      reviewedById: user.id,
      reviewedAt,
      reviewNote: 'Looks good — approved.',
    });
    created.timesheetIds.push(sheet.id);
  }

  if (!takenWeeks.has(thisMonday)) {
    const pastWorkDays = thisDates.slice(0, 5).filter((d) => d < today);
    const daysToFill = pastWorkDays.length ? pastWorkDays.map((_, idx) => idx) : [0];
    const entries = daysToFill.flatMap((day) =>
      THIS_WEEK_TEMPLATE.map((e) => ({ day, ...e, projectId, project: projectName })),
    );
    const totalMinutes = entries.reduce((sum, e) => sum + e.minutes, 0);
    const sheet = await Timesheet.create({
      organizationId,
      userId: user.id,
      weekStart: thisMonday,
      status: 'draft',
      entries,
      totalMinutes,
      note: null,
    });
    created.timesheetIds.push(sheet.id);
  }

  return created;
}

/** Removes only the sample HR records created alongside a sample project. */
export async function wipeSampleHrData(sampleHr) {
  if (!sampleHr || typeof sampleHr !== 'object') return;
  const { attendanceRecordIds = [], regularizationIds = [], timesheetIds = [] } = sampleHr;
  await Promise.all([
    attendanceRecordIds.length ? AttendanceRecord.destroy({ where: { id: { [Op.in]: attendanceRecordIds } } }) : null,
    regularizationIds.length ? AttendanceRegularization.destroy({ where: { id: { [Op.in]: regularizationIds } } }) : null,
    timesheetIds.length ? Timesheet.destroy({ where: { id: { [Op.in]: timesheetIds } } }) : null,
  ]);
}
