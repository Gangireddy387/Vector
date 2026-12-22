import * as apiTokenService from './api-token.service.js';
import * as authService from './auth.service.js';
import * as sessionService from './session.service.js';
import { logAuthForUser, requestAuditMeta } from '../workspace/workspace-audit.service.js';

/** IP, browser, and the location this browser reported for the new session. */
function signInMeta(req) {
  return { ...requestAuditMeta(req), location: req.body?.location ?? null };
}

export const register = async (req, res) => res.status(201).json(await authService.register(req.body, signInMeta(req)));
export const login = async (req, res) => res.json(await authService.login(req.body, signInMeta(req)));
export const verifyMfaLogin = async (req, res) => res.json(await authService.verifyMfaLogin(req.body, signInMeta(req)));
export const me = async (req, res) =>
  res.json(await authService.describeSession(req.user, req.organizationMemberships.find((membership) => membership.organizationId === req.organization?.id), req.organizationMemberships));

export const forgotPassword = async (req, res) => {
  await authService.requestPasswordReset(req.body);
  res.json({ message: 'A reset link is on its way.' });
};

export const resetPassword = async (req, res) => res.json(await authService.resetPassword(req.body, signInMeta(req)));
export const acceptInvite = async (req, res) => res.json(await authService.acceptInvite(req.body, signInMeta(req)));
export const acceptInviteQuick = async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await authService.acceptInviteQuick(req.body, signInMeta(req)));
};
export const updateProfile = async (req, res) => {
  const user = await authService.updateProfile(req.user, req.body);
  res.json({ user: { ...user, workspaceRole: req.organizationRole ?? 'member' } });
};

/** Other sessions are signed out; this one continues with the returned token. */
export const changePassword = async (req, res) =>
  res.json(await authService.changePassword(req.user, req.body, { sessionId: req.sessionId, meta: requestAuditMeta(req) }));
export const revokeOtherSessions = async (req, res) =>
  res.json(await authService.revokeOtherSessions(req.user, requestAuditMeta(req), req.sessionId));

/** The signed-in devices. An older token (no session id yet) is upgraded: the response then carries a new `token`. */
export const listSessions = async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await sessionService.listSessions(req.user, { currentSessionId: req.sessionId, meta: requestAuditMeta(req) }));
};
/** Single sign-on creates the session before the browser returns, so the location is attached just after. */
export const attachSessionLocation = async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await sessionService.attachSessionLocation(req.user, req.sessionId, req.body));
};

export const revokeSession = async (req, res) => {
  const result = await sessionService.revokeSession(req.user, req.params.sessionId, req.sessionId);
  void logAuthForUser(req.user.id, {
    action: 'auth.session_revoked',
    meta: {
      sessionId: req.params.sessionId,
      device: result.device,
      deviceIp: result.publicIp ?? result.ip,
      deviceLocation: result.location,
      ...requestAuditMeta(req),
    },
  });
  res.json({ revoked: true });
};

export const setupMfa = async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await authService.setupMfa(req.user));
};
export const confirmMfa = async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const result = await authService.confirmMfa(req.user, req.body);
  res.json({
    recoveryCodes: result.recoveryCodes,
    user: { ...result.user, workspaceRole: req.organizationRole ?? 'member' },
  });
};
export const disableMfa = async (req, res) => {
  const result = await authService.disableMfa(req.user, req.body);
  res.json({ user: { ...result.user, workspaceRole: req.organizationRole ?? 'member' } });
};
export const regenerateMfaRecovery = async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await authService.regenerateMfaRecovery(req.user, req.body));
};

export const exportAccount = async (req, res) => {
  const payload = await authService.exportAccount(req.user);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="vector-account-export.json"`);
  res.json(payload);
};

export const deleteAccount = async (req, res) => {
  await authService.deleteAccount(req.user, req.body);
  res.status(204).end();
};

export const listApiTokens = async (req, res) => res.json(await apiTokenService.listApiTokens(req.user.id));
export const createApiToken = async (req, res) => {
  const result = await apiTokenService.createApiToken(req.user.id, req.body);
  void logAuthForUser(req.user.id, {
    action: 'auth.api_token_created',
    meta: { name: req.body?.name ?? null, ...requestAuditMeta(req) },
  });
  res.status(201).json(result);
};
export const revokeApiToken = async (req, res) => {
  const result = await apiTokenService.revokeApiToken(req.user.id, req.params.tokenId);
  void logAuthForUser(req.user.id, {
    action: 'auth.api_token_revoked',
    meta: { tokenId: req.params.tokenId, ...requestAuditMeta(req) },
  });
  res.json(result);
};
