import { z } from 'zod';
import { TIMESHEET_STATUSES } from './timesheet.model.js';

const uuid = z.string().uuid();
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the YYYY-MM-DD format');
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use the HH:mm format');

export const idParams = z.object({ id: uuid });
export const weekQuery = z.object({ weekStart: dateOnly });

const entrySchema = z.object({
  day: z.number().int().min(0).max(6),
  projectId: uuid.nullable().optional(),
  project: z.string().trim().min(1, 'Choose a project').max(120),
  activity: z.string().trim().max(120).nullable().optional(),
  start: time.nullable().optional(),
  end: time.nullable().optional(),
  minutes: z.number().int().min(0).max(1440).optional(),
  note: z.string().trim().max(300).nullable().optional(),
});

export const saveWeekBody = z.object({
  weekStart: dateOnly,
  entries: z.array(entrySchema).max(80),
  note: z.string().trim().max(500).nullable().optional(),
});

export const listQuery = z.object({
  view: z.enum(['mine', 'team']).default('mine'),
  status: z.enum(TIMESHEET_STATUSES).optional(),
  weekStart: dateOnly.optional(),
});

export const rejectBody = z.object({ note: z.string().trim().min(3, 'Tell them what to change (at least 3 characters)').max(500) });
export const remindBody = z.object({ weekStart: dateOnly });
