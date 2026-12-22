import { z } from 'zod';
import { isValidTimeZone } from '../../shared/utils/timezone.js';

const email = z.string().trim().toLowerCase().email('Enter a valid email address');
const password = z.string().min(8, 'Password must be at least 8 characters').max(128);
const name = z.string().trim().min(2, 'Name must be at least 2 characters').max(120);
export const organizationName = z.string().trim().min(2, 'Organization name must be at least 2 characters').max(80);
export const organizationSlug = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'The address needs at least 3 characters')
  .max(40, 'Keep the address under 40 characters')
  .regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/, 'Use lowercase letters, numbers and hyphens');

/** Browser location captured at sign-in. Optional: a declined or failed reading still lets the person in. */
export const sessionLocationSchema = z
  .object({
    status: z.enum(['granted', 'denied', 'unavailable']),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
    accuracy: z.number().min(0).max(100000).optional(),
  })
  .refine((value) => value.status !== 'granted' || (typeof value.lat === 'number' && typeof value.lng === 'number'), {
    message: 'Latitude and longitude are required when location is granted',
    path: ['lat'],
  });

const signInLocation = { location: sessionLocationSchema.optional() };

export const registerSchema = z.object({ name, email, password, organizationName, organizationSlug, ...signInLocation });
export const loginSchema = z.object({ email, password: z.string().min(1, 'Password is required'), ...signInLocation });
export const forgotPasswordSchema = z.object({ email });
export const resetPasswordSchema = z.object({ token: z.string().min(10), password, ...signInLocation });
export const acceptInviteSchema = z.object({ token: z.string().min(10), name, password, ...signInLocation });

export const updateProfileSchema = z.object({
  name: name.optional(),
  title: z.string().trim().max(120).nullable().optional(),
  about: z.string().trim().max(1000, 'Keep the about section under 1000 characters').nullable().optional(),
  location: z.string().trim().max(100).nullable().optional(),
  phone: z
    .string()
    .trim()
    .max(40)
    .regex(/^\+?[\d\s()-]{6,}$/, 'Use digits, spaces, dashes or brackets, e.g. +91 98765 43210')
    .nullable()
    .optional()
    .or(z.literal('').transform(() => null)),
  skills: z
    .array(z.string().trim().min(1).max(30, 'Keep each skill under 30 characters'))
    .max(15, 'Add up to 15 skills')
    .transform((skills) => skills.filter((skill, index) => skills.findIndex((other) => other.toLowerCase() === skill.toLowerCase()) === index))
    .optional(),
  timezone: z.string().trim().max(64).refine(isValidTimeZone, 'Choose a valid time zone').optional(),
  avatarColor: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
  preferences: z
    .object({
      emailNotifications: z.boolean().optional(),
      dailyDigest: z.boolean().optional(),
      /** Device push for mentions, standups, due dates and similar (default on). */
      pushEnabled: z.boolean().optional(),
      /** Weekly reports overview email (picked up by the digest-style job). */
      weeklyReportsEmail: z.boolean().optional(),
      /** Follow the device's time zone automatically (default) instead of a fixed one. */
      autoTimezone: z.boolean().optional(),
      /** Starred projects per organization id → project ids. */
      favoriteProjectIds: z.record(z.string().uuid(), z.array(z.string().uuid()).max(200)).optional(),
      /** Chosen sounds (ids from the frontend's sound library) and their loudness; used when the plan includes custom sounds. */
      sounds: z
        .object({
          ringtone: z.string().regex(/^[a-z-]{2,20}$/),
          message: z.string().regex(/^[a-z-]{2,20}$/),
          notification: z.string().regex(/^[a-z-]{2,20}$/),
          volume: z.number().int().min(0).max(100),
        })
        .partial()
        .optional(),
      /**
       * Local-time window when email and device push are paused (in-app inbox still updates; calls still ring).
       * Overnight windows wrap past midnight (e.g. 22:00 → 07:00).
       */
      quietHours: z
        .object({
          enabled: z.boolean().optional(),
          start: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Use HH:mm').optional(),
          end: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Use HH:mm').optional(),
        })
        .optional(),
    })
    .optional(),
});

/** `currentPassword` may be left out only while replacing a temporary password (checked by the service). */
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).optional(),
  newPassword: password,
});

export const acceptInviteQuickSchema = z.object({ token: z.string().min(10), location: sessionLocationSchema.optional() });

/** Password accounts send `password`; OAuth-only accounts send `confirmEmail` (checked in the service). */
export const deleteAccountSchema = z
  .object({
    password: z.string().min(1).optional(),
    confirmEmail: z.string().trim().email('Enter a valid email address').optional(),
  })
  .refine((body) => Boolean(body.password) || Boolean(body.confirmEmail), {
    message: 'Confirm with your password or account email',
    path: ['password'],
  });

const totpCode = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'Enter the 6-digit code from your authenticator app');
const recoveryCode = z
  .string()
  .trim()
  .min(8, 'Enter a recovery code')
  .max(32);

export const mfaLoginSchema = z
  .object({
    mfaToken: z.string().min(20),
    code: totpCode.optional(),
    recoveryCode: recoveryCode.optional(),
    location: sessionLocationSchema.optional(),
  })
  .refine((body) => Boolean(body.code) !== Boolean(body.recoveryCode), {
    message: 'Enter either an authenticator code or a recovery code',
    path: ['code'],
  });

export const mfaConfirmSchema = z.object({ code: totpCode });

export const mfaDisableSchema = z
  .object({
    password: z.string().min(1, 'Password is required'),
    code: totpCode.optional(),
    recoveryCode: recoveryCode.optional(),
  })
  .refine((body) => Boolean(body.code) !== Boolean(body.recoveryCode), {
    message: 'Enter either an authenticator code or a recovery code',
    path: ['code'],
  });

export const mfaRegenerateSchema = z.object({
  password: z.string().min(1, 'Password is required'),
  code: totpCode,
});
