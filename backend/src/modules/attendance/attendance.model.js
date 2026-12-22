import { DataTypes, Model } from 'sequelize';
import { sequelize } from '../../database/connection.js';

/** How a day was recorded: from a person's own punch, an approved correction, approved leave, or an HR edit. */
export const ATTENDANCE_SOURCES = ['web', 'regularized', 'leave', 'manual'];
export const ATTENDANCE_WORK_MODES = ['office', 'remote'];
/** Stored day outcomes. `leave` is paid, `unpaid_leave` becomes loss of pay. */
export const ATTENDANCE_STATUSES = ['present', 'half_day', 'absent', 'leave', 'unpaid_leave'];
export const REGULARIZATION_STATUSES = ['pending', 'approved', 'rejected', 'cancelled'];
export const LEAVE_TYPES = ['paid', 'unpaid'];
export const LEAVE_STATUSES = ['pending', 'approved', 'rejected', 'cancelled'];
export const MISSED_TIMESHEET_ACTIONS = ['flag', 'lop'];

/**
 * One row per organization: the working-day rules attendance and timesheets are measured against.
 * A missing row means the defaults below.
 */
export class HrSetting extends Model {}

HrSetting.init(
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    organizationId: { type: DataTypes.UUID, allowNull: false, unique: true },
    /** Shift start in each person's own time zone (HH:mm). Arriving later than start + grace counts as late. */
    shiftStart: { type: DataTypes.STRING(5), allowNull: false, defaultValue: '09:00' },
    graceMinutes: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 15 },
    /** Worked minutes (check-out minus check-in) for a full day and for a half day. */
    fullDayMinutes: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 480 },
    halfDayMinutes: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 240 },
    /** Weekday numbers that are rest days, 0 = Sunday. */
    weeklyOffs: { type: DataTypes.JSON, allowNull: false, defaultValue: [0, 6] },
    overtimeEnabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    /** Worked minutes after which time counts as overtime. */
    overtimeAfterMinutes: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 540 },
    /** How many days back a person can ask to correct a day. */
    regularizationWindowDays: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 45 },
    /** Paid leave days each person can take in a calendar year. Pending and approved requests both count. */
    annualPaidLeaveDays: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 18 },
    timesheetsRequired: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    /** First Monday that needs a timesheet (null = every week). */
    timesheetsFrom: { type: DataTypes.DATEONLY, allowNull: true },
    /** Weekday (0 = Sunday) after the week ends by which the timesheet is due. */
    timesheetDueWeekday: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
    /** What a missed timesheet does to the payroll summary: just flag it, or count its working days as loss of pay. */
    timesheetMissedAction: { type: DataTypes.STRING(8), allowNull: false, defaultValue: 'flag' },
  },
  { sequelize, modelName: 'HrSetting', tableName: 'hr_settings' },
);

/** A person's day: when they checked in and out and how it counted. */
export class AttendanceRecord extends Model {}

AttendanceRecord.init(
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    organizationId: { type: DataTypes.UUID, allowNull: false },
    userId: { type: DataTypes.UUID, allowNull: false },
    /** The calendar day in the person's own time zone. */
    workDate: { type: DataTypes.DATEONLY, allowNull: false },
    checkInAt: { type: DataTypes.DATE, allowNull: true },
    checkOutAt: { type: DataTypes.DATE, allowNull: true },
    workedMinutes: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    lateMinutes: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    overtimeMinutes: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    /** Null until the day is checked out (or HR sets it). */
    status: { type: DataTypes.STRING(16), allowNull: true },
    source: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'web' },
    workMode: { type: DataTypes.STRING(8), allowNull: false, defaultValue: 'office' },
    note: { type: DataTypes.STRING(500), allowNull: true },
    /** Why they arrived late, written by the person themselves (not a correction, so the punch times do not change). */
    lateReason: { type: DataTypes.STRING(500), allowNull: true },
    lateReasonAt: { type: DataTypes.DATE, allowNull: true },
    /** pending | approved | rejected — decided only by Org Admin or HR (can self-approve). */
    lateReasonStatus: { type: DataTypes.STRING(16), allowNull: true },
    lateReasonReviewedById: { type: DataTypes.UUID, allowNull: true },
    lateReasonReviewedAt: { type: DataTypes.DATE, allowNull: true },
    lateReasonReviewNote: { type: DataTypes.STRING(500), allowNull: true },
    updatedById: { type: DataTypes.UUID, allowNull: true },
    /** Punch telemetry — captured on web punch-in/out and visible only to organization admins. */
    checkInIp: { type: DataTypes.STRING(64), allowNull: true },
    checkOutIp: { type: DataTypes.STRING(64), allowNull: true },
    checkInLat: { type: DataTypes.DOUBLE, allowNull: true },
    checkInLng: { type: DataTypes.DOUBLE, allowNull: true },
    checkInAccuracy: { type: DataTypes.INTEGER, allowNull: true },
    checkOutLat: { type: DataTypes.DOUBLE, allowNull: true },
    checkOutLng: { type: DataTypes.DOUBLE, allowNull: true },
    checkOutAccuracy: { type: DataTypes.INTEGER, allowNull: true },
  },
  {
    sequelize,
    modelName: 'AttendanceRecord',
    tableName: 'attendance_records',
    indexes: [
      { unique: true, fields: ['user_id', 'work_date'] },
      { fields: ['organization_id', 'work_date'] },
    ],
  },
);

/** A request to correct a day (forgot to punch, wrong time) that a manager or HR approves. */
export class AttendanceRegularization extends Model {}

AttendanceRegularization.init(
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    organizationId: { type: DataTypes.UUID, allowNull: false },
    userId: { type: DataTypes.UUID, allowNull: false },
    workDate: { type: DataTypes.DATEONLY, allowNull: false },
    checkInAt: { type: DataTypes.DATE, allowNull: false },
    checkOutAt: { type: DataTypes.DATE, allowNull: false },
    reason: { type: DataTypes.STRING(500), allowNull: false },
    status: { type: DataTypes.STRING(12), allowNull: false, defaultValue: 'pending' },
    reviewedById: { type: DataTypes.UUID, allowNull: true },
    reviewedAt: { type: DataTypes.DATE, allowNull: true },
    reviewNote: { type: DataTypes.STRING(500), allowNull: true },
  },
  {
    sequelize,
    modelName: 'AttendanceRegularization',
    tableName: 'attendance_regularizations',
    indexes: [
      { fields: ['organization_id', 'status'] },
      { fields: ['user_id', 'work_date'] },
    ],
  },
);

/**
 * A request to be away. On approval each working day in the range is written onto attendance
 * as paid leave or unpaid leave, so payroll sees it without a second edit.
 */
export class LeaveRequest extends Model {}

LeaveRequest.init(
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    organizationId: { type: DataTypes.UUID, allowNull: false },
    userId: { type: DataTypes.UUID, allowNull: false },
    startDate: { type: DataTypes.DATEONLY, allowNull: false },
    endDate: { type: DataTypes.DATEONLY, allowNull: false },
    /** paid draws down the yearly balance; unpaid becomes loss of pay. */
    type: { type: DataTypes.STRING(8), allowNull: false, defaultValue: 'paid' },
    reason: { type: DataTypes.STRING(500), allowNull: false },
    /** Working days counted when the request was made (weekends and company holidays skipped). */
    days: { type: DataTypes.INTEGER, allowNull: false },
    workingDates: { type: DataTypes.JSON, allowNull: false, defaultValue: [] },
    status: { type: DataTypes.STRING(12), allowNull: false, defaultValue: 'pending' },
    reviewedById: { type: DataTypes.UUID, allowNull: true },
    reviewedAt: { type: DataTypes.DATE, allowNull: true },
    reviewNote: { type: DataTypes.STRING(500), allowNull: true },
  },
  {
    sequelize,
    modelName: 'LeaveRequest',
    tableName: 'leave_requests',
    indexes: [
      { fields: ['organization_id', 'status'] },
      { fields: ['user_id', 'start_date', 'end_date'] },
    ],
  },
);

/** A month HR has closed: its records can no longer change, and its summary is what goes to payroll. */
export class AttendancePeriod extends Model {}

AttendancePeriod.init(
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    organizationId: { type: DataTypes.UUID, allowNull: false },
    year: { type: DataTypes.INTEGER, allowNull: false },
    month: { type: DataTypes.INTEGER, allowNull: false },
    closedAt: { type: DataTypes.DATE, allowNull: false },
    closedById: { type: DataTypes.UUID, allowNull: true },
    /** Totals across everyone at the moment of closing. */
    summary: { type: DataTypes.JSON, allowNull: true },
  },
  {
    sequelize,
    modelName: 'AttendancePeriod',
    tableName: 'attendance_periods',
    indexes: [{ unique: true, fields: ['organization_id', 'year', 'month'] }],
  },
);

/** A company holiday. Optional holidays are still working days. */
export class OrgHoliday extends Model {}

OrgHoliday.init(
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    organizationId: { type: DataTypes.UUID, allowNull: false },
    date: { type: DataTypes.DATEONLY, allowNull: false },
    name: { type: DataTypes.STRING(120), allowNull: false },
    isOptional: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  },
  {
    sequelize,
    modelName: 'OrgHoliday',
    tableName: 'org_holidays',
    indexes: [{ unique: true, fields: ['organization_id', 'date'] }],
  },
);
