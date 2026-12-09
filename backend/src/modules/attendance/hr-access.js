import { Op } from 'sequelize';
import { Department, OrganizationMember, Team, TeamMember, User } from '../../database/models.js';
import { ApiError } from '../../shared/errors/api-error.js';
import { USER_SUMMARY_ATTRIBUTES } from '../users/user.model.js';

/** Org admin only (strictly higher than HR — used for sensitive punch IP/GPS telemetry). */
export const isOrgAdmin = (req) => req.organizationRole === 'admin';

/** HR = organization admins, or a custom role that includes the `workspace.hr` permission. */
export const isHr = (req) => req.organizationRole === 'admin' || (req.organizationPermissions ?? []).includes('workspace.hr');

export function requireHr(req, _res, next) {
  if (!isHr(req)) throw ApiError.forbidden('Only HR can do this');
  next();
}

/** Organization admins (used for late-arrival approvals — never team leads). */
export async function hrAdminIdsFor(organizationId, { excludeUserId = null } = {}) {
  const where = { organizationId, role: 'admin', status: 'active' };
  if (excludeUserId) where.userId = { [Op.ne]: excludeUserId };
  const admins = await OrganizationMember.findAll({ where, attributes: ['userId'] });
  return admins.map((admin) => admin.userId);
}

/** Team lead and department head for each team the person is in (never the person themselves). */
export async function approverIdsFor(organizationId, userId) {
  const teamLinks = await TeamMember.findAll({ where: { userId }, attributes: ['teamId'] });
  const teamIds = teamLinks.map((link) => link.teamId);
  const ids = new Set();
  if (teamIds.length) {
    const teams = await Team.findAll({ where: { id: teamIds, organizationId }, attributes: ['leadId', 'departmentId'] });
    const departmentIds = [...new Set(teams.map((team) => team.departmentId))];
    teams.forEach((team) => team.leadId && ids.add(team.leadId));
    if (departmentIds.length) {
      const departments = await Department.findAll({ where: { id: departmentIds, organizationId }, attributes: ['headId'] });
      departments.forEach((department) => department.headId && ids.add(department.headId));
    }
  }
  ids.delete(userId);
  if (ids.size) return [...ids];
  // No lead or head above them: HR (organization admins) review instead.
  const admins = await OrganizationMember.findAll({ where: { organizationId, role: 'admin', status: 'active', userId: { [Op.ne]: userId } }, attributes: ['userId'] });
  return admins.map((admin) => admin.userId);
}

/** People who report to `managerId`: members of teams they lead, or of any team in a department they head. */
export async function reportIdsOf(organizationId, managerId) {
  const led = await Team.findAll({ where: { organizationId, leadId: managerId }, attributes: ['id'] });
  const headed = await Department.findAll({ where: { organizationId, headId: managerId }, attributes: ['id'] });
  const teamIds = new Set(led.map((team) => team.id));
  if (headed.length) {
    const inDepartments = await Team.findAll({ where: { organizationId, departmentId: headed.map((department) => department.id) }, attributes: ['id'] });
    inDepartments.forEach((team) => teamIds.add(team.id));
  }
  if (!teamIds.size) return [];
  const links = await TeamMember.findAll({ where: { teamId: [...teamIds] }, attributes: ['userId'] });
  const ids = new Set(links.map((link) => link.userId));
  ids.delete(managerId);
  return [...ids];
}

/**
 * Who the signed-in person may review: everyone for HR, otherwise the people who report to them.
 * `userIds` is `null` for "everyone".
 */
export async function reviewScope(req) {
  if (isHr(req)) return { all: true, userIds: null };
  const userIds = await reportIdsOf(req.organization.id, req.user.id);
  return { all: false, userIds };
}

export const inScope = (scope, userId) => scope.all || scope.userIds.includes(userId);

/** Throws unless the signed-in person is HR or the target's lead/head. Nobody reviews themselves. */
export async function assertCanReview(req, targetUserId) {
  if (targetUserId === req.user.id) throw ApiError.forbidden('You cannot review your own request');
  const scope = await reviewScope(req);
  if (!inScope(scope, targetUserId)) throw ApiError.forbidden('Only their team lead, department head or HR can do this');
  return scope;
}

/** Active members of the organization (optionally only some), with their join date. */
export async function activeMembers(organizationId, userIds = null) {
  const where = { organizationId, status: 'active' };
  if (userIds) where.userId = userIds;
  const members = await OrganizationMember.findAll({
    where,
    include: [{ model: User, as: 'user', attributes: [...USER_SUMMARY_ATTRIBUTES, 'timezone', 'status'] }],
  });
  return members
    .filter((member) => member.user)
    .map((member) => ({ user: member.user, employedFrom: member.createdAt.toISOString().slice(0, 10) }))
    .sort((a, b) => a.user.name.localeCompare(b.user.name));
}
