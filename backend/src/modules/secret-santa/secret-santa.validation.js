import { z } from 'zod';

export const drawIdParams = z.object({ drawId: z.string().uuid() });

export const createDrawSchema = z.object({
  teamId: z.string().uuid(),
  name: z.string().trim().min(2).max(80).optional(),
});

export const participantsSchema = z.object({
  userIds: z.array(z.string().uuid()).min(3, 'Choose at least 3 people').max(200),
});

export const sendDrawSchema = z.object({
  sendEmail: z.boolean(),
});

export const scheduleSeasonSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the YYYY-MM-DD format'),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use the HH:mm format'),
  sendEmail: z.boolean(),
});
