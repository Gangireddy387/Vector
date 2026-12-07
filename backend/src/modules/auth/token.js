import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from '../../config/index.js';

/**
 * Every token says what it is for (`typ`), so a token made for one purpose (a guest pass, a recording link) is never
 * accepted as a sign-in. Sign-in tokens also carry the account's `tokenVersion`: changing or resetting the password
 * raises it, which signs out every other session.
 */
export const TOKEN_TYPES = Object.freeze({
  access: 'access',
  guest: 'guest',
  recording: 'recording',
  file: 'file',
  oauth: 'oauth',
  /** Short-lived: Google/Microsoft login in flight (provider + optional redirect). */
  loginOAuth: 'login_oauth',
  /** Short-lived: password was accepted; a TOTP or recovery code is still required. */
  mfa: 'mfa',
  /** Unlocks a password-protected public share link (24h). */
  shareAccess: 'share_access',
});

/**
 * `expiresIn` overrides the default session length (e.g. embed connect uses the org admin’s choice).
 * Embed sessions also pass `embedAppId` + `embedSessionVersion` so turning the partner app Off can revoke them.
 */
export const signAccessToken = (user, { expiresIn, embedAppId, embedSessionVersion, sessionId } = {}) =>
  jwt.sign(
    {
      sub: user.id,
      email: user.email,
      typ: TOKEN_TYPES.access,
      ver: user.tokenVersion ?? 0,
      /** Which listed session (browser/device) this token belongs to; see `session.service.js`. */
      ...(sessionId ? { sid: sessionId } : {}),
      ...(embedAppId
        ? { eid: embedAppId, ever: embedSessionVersion ?? 0 }
        : {}),
    },
    config.jwt.secret,
    { expiresIn: expiresIn || config.jwt.expiresIn },
  );

/** After password check when MFA is on — only accepted by `POST /auth/login/mfa`. */
/** `method` remembers how sign-in started (password / google / microsoft / oidc) for audit after MFA. */
export const signMfaToken = (user, { method = 'password' } = {}) =>
  jwt.sign(
    { sub: user.id, email: user.email, typ: TOKEN_TYPES.mfa, ver: user.tokenVersion ?? 0, method },
    config.jwt.secret,
    { expiresIn: '5m' },
  );

/** Any valid token; check `typ` with `isAccessToken` (or the purpose-specific helpers) before trusting it. */
export const verifyAccessToken = (token) => jwt.verify(token, config.jwt.secret);

/** Sign-in tokens issued before tokens had a type count as sign-in tokens. */
export const isAccessToken = (payload) => payload?.typ === TOKEN_TYPES.access || payload?.typ === undefined;

export const isMfaToken = (payload) => payload?.typ === TOKEN_TYPES.mfa;

/** Whether a sign-in token was issued before the account's latest password change. */
export const isRevoked = (payload, user) => (payload.ver ?? 0) !== (user.tokenVersion ?? 0);

/** A pass for someone outside the organization to join one meeting's call; it opens nothing else. */
export const signGuestToken = ({ meetingId, guestId, name }) =>
  jwt.sign({ typ: TOKEN_TYPES.guest, mid: meetingId, gid: guestId, name }, config.jwt.secret, { expiresIn: '12h' });

/** After the share password is accepted — only unlocks that one share link. */
export const signShareAccessToken = (shareId) =>
  jwt.sign({ typ: TOKEN_TYPES.shareAccess, sid: shareId }, config.jwt.secret, { expiresIn: '24h' });

export const isShareAccessToken = (payload) => payload?.typ === TOKEN_TYPES.shareAccess;

/** A short-lived link to one call recording (video players cannot send a sign-in header). */
export const signRecordingToken = (recordingId) => jwt.sign({ typ: TOKEN_TYPES.recording, rid: recordingId }, config.jwt.secret, { expiresIn: '6h' });

/** A short-lived link to one file shared in a call's chat (images show inline, so the browser loads them by address). */
export const signFileToken = (fileId) => jwt.sign({ typ: TOKEN_TYPES.file, fid: fileId }, config.jwt.secret, { expiresIn: '2h' });

/** Carries who started connecting a calendar through the provider's sign-in page and back (10 minutes). */
export const signOAuthState = ({ userId, provider }) => jwt.sign({ typ: TOKEN_TYPES.oauth, sub: userId, provider }, config.jwt.secret, { expiresIn: '10m' });

/** Carries which provider started a sign-in (and where to return) through the OAuth round-trip. */
export const signLoginOAuthState = ({ provider, redirect = '/', microsoftTenant = null, organizationId = null } = {}) =>
  jwt.sign(
    {
      typ: TOKEN_TYPES.loginOAuth,
      provider,
      redirect,
      ...(microsoftTenant ? { microsoftTenant } : {}),
      ...(organizationId ? { organizationId } : {}),
    },
    config.jwt.secret,
    { expiresIn: '10m' },
  );

export const isLoginOAuthState = (payload) => payload?.typ === TOKEN_TYPES.loginOAuth;

/** One-time tokens (invites, password resets): the raw value is emailed, only the hash is stored. */
export const createOneTimeToken = () => {
  const raw = crypto.randomBytes(32).toString('hex');
  return { raw, hash: hashOneTimeToken(raw) };
};

export const hashOneTimeToken = (raw) => crypto.createHash('sha256').update(String(raw)).digest('hex');
