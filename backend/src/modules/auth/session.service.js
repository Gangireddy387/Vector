import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { Op } from 'sequelize';
import { isProduction } from '../../config/index.js';
import { User, UserSession } from '../../database/models.js';
import { ApiError } from '../../shared/errors/api-error.js';
import { disconnectUser } from '../../shared/realtime/socket.js';
import { ipKind, lookupLocation, normalizeIp } from './geoip.service.js';
import { thisComputerIp } from './local-network.js';
import { signAccessToken } from './token.js';
import { describeDevice, parseUserAgent } from './user-agent.js';

export { describeDevice };

/** "Last active" follows real use, at most one write a minute per session. */
const TOUCH_INTERVAL_MS = 60_000;
/** Ended sessions are kept this long (so a person sees what just happened), then removed. */
const KEEP_ENDED_MS = 7 * 24 * 60 * 60 * 1000;
/** Looking up where sessions signed in from must never make the list slow: at most this many per request. */
const BACKFILL_PER_LIST = 5;

/**
 * The address the device reaches the internet from, and where that is. When the API received the sign-in from the
 * internet that is the address itself. When it came from this computer or a local network (development, or an office
 * server), the API's own outbound address is the best answer outside production; in production it would be the
 * server's location, which is misleading, so nothing is shown.
 */
async function resolveNetwork(ip) {
  const kind = ipKind(ip);
  if (kind === 'public') {
    const location = await lookupLocation(ip);
    return { publicIp: ip, location, resolved: Boolean(location) };
  }
  if (kind && !isProduction) {
    const location = await lookupLocation(null);
    return { publicIp: location?.ip ?? null, location, resolved: Boolean(location) };
  }
  return { publicIp: null, location: null, resolved: true };
}

/** Looks up and saves where a session signed in from. A failed lookup leaves it unchecked so a later list tries again. */
async function enrichSession(row) {
  const { publicIp, location, resolved } = await resolveNetwork(normalizeIp(row.ip));
  if (!resolved) return row;
  return row.update({
    ...(publicIp ? { publicIp } : {}),
    city: location?.city ?? null,
    region: location?.region ?? null,
    country: location?.country ?? null,
    countryCode: location?.countryCode ?? null,
    timezone: location?.timezone ?? null,
    isp: location?.isp ?? null,
    geoCheckedAt: new Date(),
  });
}

/** "Hyderabad, Telangana, India" (no repeats such as "Singapore, Singapore"). */
function locationLabel(row) {
  const parts = [row.city, row.region, row.country].filter(Boolean);
  return parts.filter((part, index) => part !== parts[index - 1]).join(', ') || null;
}

/**
 * The device's address on its own network ("system IP"). The API only sees where a connection came from, and a sign-in
 * from the same computer as the API arrives as `::1`/`127.0.0.1`. That computer's real address on the network is then
 * the answer (outside production, like the location fallback); `viaLoopback` says it was worked out this way.
 */
function systemAddress(row) {
  if (ipKind(row.ip) === 'loopback' && !isProduction) {
    const local = thisComputerIp();
    if (local) return { ip: local, viaLoopback: true };
  }
  return { ip: row.ip, viaLoopback: false };
}

const toPublic = (row, currentId) => {
  const agent = parseUserAgent(row.userAgent);
  const system = systemAddress(row);
  return {
    id: row.id,
    device: describeDevice(row.userAgent),
    browser: agent.browser ? { name: agent.browser, version: agent.browserVersion } : null,
    os: agent.os ? { name: agent.os, version: agent.osVersion } : null,
    deviceType: agent.deviceType,
    userAgent: row.userAgent,
    /** The device's address on its own network: a local network (`private`), this API's computer, or the internet (`public`). */
    systemIp: system.ip,
    systemIpKind: ipKind(system.ip),
    /** The sign-in came from the same computer as the API; `connectedVia` is what the connection itself showed (`::1`). */
    viaLoopback: system.viaLoopback,
    connectedVia: system.viaLoopback ? row.ip : null,
    publicIp: row.publicIp,
    location: row.geoCheckedAt || row.city || row.country
      ? {
          label: locationLabel(row),
          city: row.city,
          region: row.region,
          country: row.country,
          countryCode: row.countryCode,
          timezone: row.timezone,
          isp: row.isp,
        }
      : null,
    method: row.method,
    createdAt: row.createdAt,
    lastActiveAt: row.lastActiveAt,
    current: row.id === currentId,
  };
};

const isLive = (row) => !row.revokedAt && row.expiresAt.getTime() > Date.now();

/**
 * Signs the person in on one browser/device: records the session and returns the access token that carries its id.
 * Passing `sessionId` renews that session's token instead (after a password change, for example).
 */
export async function startSession(user, meta = {}, { sessionId } = {}) {
  const existing = sessionId ? await UserSession.findOne({ where: { id: sessionId, userId: user.id } }) : null;
  const id = existing && isLive(existing) ? existing.id : crypto.randomUUID();
  const token = signAccessToken(user, { sessionId: id });
  const expiresAt = new Date(jwt.decode(token).exp * 1000);

  if (existing && existing.id === id) {
    await existing.update({ expiresAt, lastActiveAt: new Date() });
  } else {
    const ip = normalizeIp(meta.ip);
    const created = await UserSession.create({
      id,
      userId: user.id,
      userAgent: meta.userAgent ?? null,
      ip,
      publicIp: ipKind(ip) === 'public' ? ip : null,
      method: meta.method ?? null,
      expiresAt,
    });
    // Where it signed in from is looked up in the background; signing in never waits for it.
    void enrichSession(created).catch(() => undefined);
    void UserSession.destroy({
      where: {
        userId: user.id,
        [Op.or]: [{ expiresAt: { [Op.lt]: new Date() } }, { revokedAt: { [Op.lt]: new Date(Date.now() - KEEP_ENDED_MS) } }],
      },
    }).catch(() => undefined);
  }
  return { token, sessionId: id };
}

/**
 * Whether a token's session is still allowed. Tokens without `sid` (issued before sessions were listed, or embed
 * sessions) are not tracked here and pass. Also records that the session was just used.
 */
export async function sessionInvalidReason(payload) {
  if (!payload?.sid) return null;
  const row = await UserSession.findOne({ where: { id: payload.sid, userId: payload.sub } });
  if (!row) return 'This session was signed out. Please sign in again.';
  if (row.revokedAt) return 'This device was signed out from another session. Please sign in again.';
  if (!row.lastActiveAt || Date.now() - row.lastActiveAt.getTime() > TOUCH_INTERVAL_MS) {
    void UserSession.update({ lastActiveAt: new Date() }, { where: { id: row.id }, silent: true }).catch(() => undefined);
  }
  return null;
}

/**
 * The person's signed-in devices, newest activity first. A request made with an older token (no `sid`) is given a
 * session now and the new token to use from here on, so this device always appears in its own list.
 */
export async function listSessions(user, { currentSessionId, meta = {} } = {}) {
  let token = null;
  let currentId = currentSessionId ?? null;
  if (!currentId) {
    const fresh = await User.findByPk(user.id);
    ({ token, sessionId: currentId } = await startSession(fresh, meta));
  }
  const rows = await UserSession.findAll({
    where: { userId: user.id, revokedAt: null, expiresAt: { [Op.gt]: new Date() } },
    order: [['lastActiveAt', 'DESC']],
  });
  // Sessions that signed in before locations were recorded (or whose lookup failed) get theirs now.
  const unchecked = rows.filter((row) => !row.geoCheckedAt).slice(0, BACKFILL_PER_LIST);
  await Promise.allSettled(unchecked.map((row) => enrichSession(row)));
  return { sessions: rows.map((row) => toPublic(row, currentId)), ...(token ? { token } : {}) };
}

/** Signs one other device out. This device uses the normal sign-out. */
export async function revokeSession(user, sessionId, currentSessionId) {
  if (sessionId === currentSessionId) throw ApiError.badRequest('This is the device you are using. Use Sign out instead.');
  const row = await UserSession.findOne({ where: { id: sessionId, userId: user.id } });
  if (!row || !isLive(row)) throw ApiError.notFound('Session not found');
  await row.update({ revokedAt: new Date() });
  // Open connections of the signed-out device close; the others reconnect on their own.
  disconnectUser(user.id);
  return { revoked: true, device: describeDevice(row.userAgent), ip: row.ip, publicIp: row.publicIp, location: locationLabel(row) };
}

/** Ends every session except one (all of them when `exceptSessionId` is empty). */
export async function revokeOtherSessionRows(userId, exceptSessionId) {
  await UserSession.update(
    { revokedAt: new Date() },
    { where: { userId, revokedAt: null, ...(exceptSessionId ? { id: { [Op.ne]: exceptSessionId } } : {}) } },
  );
}
