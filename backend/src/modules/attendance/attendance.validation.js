import { z } from 'zod';
import {
  ATTENDANCE_STATUSES,
  ATTENDANCE_WORK_MODES,
  LEAVE_STATUSES,
  LEAVE_TYPES,
  MISSED_TIMESHEET_ACTIONS,
  REGULARIZATION_STATUSES,
} from './attendance.model.js';

const uuid = z.string().uuid();
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the YYYY-MM-DD format');
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use the HH:mm format');
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use the YYYY-MM format');

export const idParams = z.object({ id: uuid });
export const recordParams = z.object({ recordId: uuid });
export const periodParams = z.object({ year: z.coerce.number().int().min(2000).max(2100), month: z.coerce.number().int().min(1).max(12) });

const location = z
  .object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    accuracy: z.number().min(0).max(100000).optional(),
  })
  .optional();

export const punchInBody = z.object({ workMode: z.enum(ATTENDANCE_WORK_MODES).optional(), location }).default({});
export const punchOutBody = z.object({ location }).default({});

export const calendarQuery = z.object({ month, userId: uuid.optional() });
export const dailyQuery = z.object({ date: dateOnly, search: z.string().trim().max(80).optional() });
export const yearQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100).default(new Date().getFullYear()) });
export const onlineHolidaysQuery = z.object({
  country: z.string().trim().length(2, 'Use a 2-letter country code'),
  year: z.coerce.number().int().min(2000).max(2100).default(new Date().getFullYear()),
});
export const importHolidaysBody = z.object({
  holidays: z
    .array(
      z.object({
        date: dateOnly,
        name: z.string().trim().min(1).max(120),
        isOptional: z.boolean().default(false),
      }),
    )
    .min(1, 'Select at least one holiday to import')
    .max(200),
});
export const payrollQuery = z.object({ month, format: z.enum(['json', 'csv', 'xlsx', 'doc']).default('json') });

export const saveRecordBody = z.object({
  userId: uuid,
  workDate: dateOnly,
  checkIn: time.optional(),
  checkOut: time.optional(),
  status: z.enum(ATTENDANCE_STATUSES).optional(),
  workMode: z.enum(ATTENDANCE_WORK_MODES).optional(),
  note: z.string().trim().min(3, 'Add a short reason for the change').max(500),
});

export const listRegularizationsQuery = z.object({
  view: z.enum(['mine', 'team']).default('mine'),
  status: z.enum(REGULARIZATION_STATUSES).optional(),
});
export const requestRegularizationBody = z.object({
  workDate: dateOnly,
  checkIn: time,
  checkOut: time,
  reason: z.string().trim().min(5, 'Explain what happened (at least 5 characters)').max(500),
});
export const rejectBody = z.object({ note: z.string().trim().max(500).optional() }).default({});
export const lateReasonBody = z.object({
  workDate: dateOnly.optional(),
  reason: z.string().trim().min(5, 'Tell us why you were late (at least 5 characters)').max(500),
});
export const listLateRequestsQuery = z.object({
  status: z.enum(['pending', 'approved', 'rejected']).optional(),
});

export const settingsBody = z
  .object({
    shiftStart: time,
    graceMinutes: z.number().int().min(0).max(240),
    fullDayMinutes: z.number().int().min(60).max(1440),
    halfDayMinutes: z.number().int().min(30).max(1440),
    weeklyOffs: z.array(z.number().int().min(0).max(6)).max(6),
    overtimeEnabled: z.boolean(),
    overtimeAfterMinutes: z.number().int().min(60).max(1440),
    regularizationWindowDays: z.number().int().min(1).max(180),
    annualPaidLeaveDays: z.number().int().min(0).max(365),
    timesheetsRequired: z.boolean(),
    timesheetsFrom: dateOnly.nullable(),
    timesheetDueWeekday: z.number().int().min(0).max(6),
    timesheetMissedAction: z.enum(MISSED_TIMESHEET_ACTIONS),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: 'Nothing to update' });

export const listLeaveQuery = z.object({
  view: z.enum(['mine', 'team']).default('mine'),
  status: z.enum(LEAVE_STATUSES).optional(),
});
export const leaveBalanceQuery = z.object({
  year: z.coerce.number().int().min(2000).max(2100).default(new Date().getFullYear()),
});
export const leavePreviewQuery = z.object({
  startDate: dateOnly,
  endDate: dateOnly,
  type: z.enum(LEAVE_TYPES).default('paid'),
});
export const requestLeaveBody = z.object({
  startDate: dateOnly,
  endDate: dateOnly,
  type: z.enum(LEAVE_TYPES).default('paid'),
  reason: z.string().trim().min(5, 'Say why you need leave (at least 5 characters)').max(500),
});
export const leaveAwayQuery = z.object({ from: dateOnly, to: dateOnly });

export const createHolidayBody = z.object({ date: dateOnly, name: z.string().trim().min(1).max(120), isOptional: z.boolean().default(false) });
export const updateHolidayBody = createHolidayBody.partial().refine((value) => Object.keys(value).length > 0, { message: 'Nothing to update' });
