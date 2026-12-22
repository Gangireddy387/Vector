import { Op } from 'sequelize';
import {
  Department,
  OrganizationMember,
  SecretSantaGame,
  SecretSantaParticipant,
  Team,
  TeamMember,
  User,
} from '../../database/models.js';
import { ApiError } from '../../shared/errors/api-error.js';
import { sendEmail } from '../../shared/services/email.service.js';
import { secretSantaEmail } from '../../shared/services/email-templates.js';
import { notifyUsers } from '../notifications/notification.service.js';
import { USER_SUMMARY_ATTRIBUTES } from '../users/user.model.js';
import { shuffleAssignments } from './secret-santa.shuffle.js';

const OPEN = ['draft', 'shuffled', 'sent'];
const usableEmail = (email) => Boolean(email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && !email.endsWith('@deleted.invalid'));

async function findTeam(organizationId, teamId) {
  const team = await Team.findOne({
    where: { id: teamId, organizationId },
    include: [{ model: Department, as: 'department', attributes: ['id', 'name'] }],
  });
  if (!team) throw ApiError.notFound('Team not found');
  return team;
}

async function findGame(organizationId, drawId) {
  const game = await SecretSantaGame.findOne({ where: { id: drawId, organizationId } });
  if (!game) throw ApiError.notFound('Secret Santa draw not found');
  return game;
}

/** Active team members, split into people who can receive the email and people who cannot. */
async function teamPeople(organizationId, teamId) {
  const memberIds = (await TeamMember.findAll({ where: { teamId }, attributes: ['userId'], raw: true })).map((row) => row.userId);
  if (!memberIds.length) return { eligible: [], skipped: [] };
  const memberships = await OrganizationMember.findAll({
    where: { organizationId, userId: { [Op.in]: memberIds }, status: 'active' },
    include: [{ model: User, as: 'user', attributes: USER_SUMMARY_ATTRIBUTES }],
  });
  const eligible = [];
  const skipped = [];
  for (const membership of memberships) {
    const user = membership.user;
    if (!user) continue;
    const person = { id: user.id, name: user.name, email: user.email, avatarColor: user.avatarColor, avatarUrl: user.avatarUrl };
    if (usableEmail(user.email)) eligible.push(person);
    else skipped.push({ ...person, reason: 'No email on this account' });
  }
  eligible.sort((a, b) => a.name.localeCompare(b.name));
  skipped.sort((a, b) => a.name.localeCompare(b.name));
  return { eligible, skipped };
}

async function loadParticipants(gameId) {
  return SecretSantaParticipant.findAll({
    where: { gameId },
    include: [
      { model: User, as: 'user', attributes: USER_SUMMARY_ATTRIBUTES },
      { model: User, as: 'assigned', attributes: USER_SUMMARY_ATTRIBUTES },
    ],
    order: [[{ model: User, as: 'user' }, 'name', 'ASC']],
  });
}

function publicPerson(user) {
  if (!user) return null;
  return { id: user.id, name: user.name, email: user.email, avatarColor: user.avatarColor, avatarUrl: user.avatarUrl };
}

async function adminDraw(game) {
  const team = await findTeam(game.organizationId, game.teamId);
  const participants = await loadParticipants(game.id);
  const people = ['draft', 'shuffled'].includes(game.status) ? await teamPeople(game.organizationId, game.teamId) : { eligible: [], skipped: [] };
  return {
    id: game.id,
    name: game.name,
    status: game.status,
    sentAt: game.sentAt,
    closedAt: game.closedAt,
    emailMembers: Boolean(game.emailMembers),
    team: { id: team.id, name: team.name, departmentName: team.department?.name ?? null },
    eligible: people.eligible,
    skipped: people.skipped,
    participants: participants.map((row) => ({
      user: publicPerson(row.user),
      email: row.email,
      emailStatus: row.emailStatus,
      confirmedAt: row.confirmedAt,
    })),
  };
}

/** Teams the admin can run, with the open draw on each. */
export async function listAdminOverview(organizationId) {
  const teams = await Team.findAll({
    where: { organizationId },
    include: [{ model: Department, as: 'department', attributes: ['id', 'name'] }],
    order: [
      [{ model: Department, as: 'department' }, 'name', 'ASC'],
      ['name', 'ASC'],
    ],
  });
  const open = await SecretSantaGame.findAll({ where: { organizationId, status: { [Op.in]: OPEN } } });
  const openByTeam = new Map(open.map((game) => [game.teamId, game]));
  const closed = await SecretSantaGame.findAll({
    where: { organizationId, status: 'closed' },
    order: [['closedAt', 'DESC']],
  });
  const historyByTeam = new Map();
  for (const game of closed) {
    const list = historyByTeam.get(game.teamId) ?? [];
    list.push({ id: game.id, status: game.status, name: game.name, closedAt: game.closedAt });
    historyByTeam.set(game.teamId, list);
  }
  const result = [];
  for (const team of teams) {
    const people = await teamPeople(organizationId, team.id);
    const game = openByTeam.get(team.id);
    const history = historyByTeam.get(team.id) ?? [];
    result.push({
      id: team.id,
      name: team.name,
      departmentName: team.department?.name ?? null,
      eligibleCount: people.eligible.length,
      openDraw: game ? { id: game.id, status: game.status, name: game.name } : null,
      lastClosedDraw: history[0] ? { id: history[0].id, status: history[0].status, name: history[0].name } : null,
      history,
    });
  }
  return { teams: result };
}

export async function getAdminDraw(organizationId, drawId) {
  return adminDraw(await findGame(organizationId, drawId));
}

export async function createDraw(organizationId, actorId, { teamId, name }) {
  const team = await findTeam(organizationId, teamId);
  const existing = await SecretSantaGame.findOne({ where: { organizationId, teamId, status: { [Op.in]: OPEN } } });
  if (existing) throw ApiError.conflict('This team already has an open Secret Santa draw');
  const { eligible } = await teamPeople(organizationId, team.id);
  if (eligible.length < 3) throw ApiError.badRequest('Secret Santa needs at least 3 team members with an email');
  const game = await SecretSantaGame.create({
    organizationId,
    teamId: team.id,
    name: name?.trim() || `${team.name} Secret Santa`,
    createdById: actorId,
    status: 'draft',
  });
  await SecretSantaParticipant.bulkCreate(eligible.map((person) => ({ gameId: game.id, userId: person.id, email: person.email })));
  return adminDraw(game);
}

/** Changes who is in a draw that has not been released. A shuffled draw goes back to draft. */
export async function setParticipants(organizationId, drawId, userIds) {
  const game = await findGame(organizationId, drawId);
  if (!['draft', 'shuffled'].includes(game.status)) throw ApiError.badRequest('This draw has already been released');
  const unique = [...new Set(userIds)];
  const { eligible } = await teamPeople(organizationId, game.teamId);
  const allowed = new Map(eligible.map((person) => [person.id, person]));
  if (unique.some((id) => !allowed.has(id))) throw ApiError.badRequest('Choose people who are on this team and have an email');
  if (unique.length < 3) throw ApiError.badRequest('Secret Santa needs at least 3 people');
  await SecretSantaParticipant.destroy({ where: { gameId: game.id } });
  await SecretSantaParticipant.bulkCreate(unique.map((id) => ({ gameId: game.id, userId: id, email: allowed.get(id).email })));
  await game.update({ status: 'draft' });
  return adminDraw(game);
}

export async function shuffleDraw(organizationId, drawId) {
  const game = await findGame(organizationId, drawId);
  if (!['draft', 'shuffled'].includes(game.status)) throw ApiError.badRequest('This draw has already been released');
  const participants = await SecretSantaParticipant.findAll({ where: { gameId: game.id } });
  if (participants.length < 3) throw ApiError.badRequest('Secret Santa needs at least 3 people');
  let pairs;
  try {
    pairs = shuffleAssignments(participants.map((row) => row.userId));
  } catch (error) {
    throw ApiError.badRequest(error.message);
  }
  const byUser = new Map(pairs.map((pair) => [pair.userId, pair.assignedUserId]));
  for (const row of participants) {
    await row.update({ assignedUserId: byUser.get(row.userId), emailStatus: 'pending', confirmedAt: null });
  }
  const firstShuffle = game.status !== 'shuffled';
  await game.update({ status: 'shuffled' });
  if (firstShuffle) {
    const team = await findTeam(organizationId, game.teamId);
    await notifyUsers({
      userIds: participants.map((row) => row.userId),
      actorId: null,
      type: 'secret_santa',
      title: 'Secret Santa is underway',
      body: `${team.name} has a sealed draw. Your match appears after the admin releases it.`,
      link: '/secret-santa',
      email: false,
    });
  }
  return adminDraw(game);
}

async function deliver(game, teamName, participants) {
  for (const row of participants) {
    const recipient = row.assigned;
    if (!recipient) {
      await row.update({ emailStatus: 'failed' });
      continue;
    }
    try {
      const result = await sendEmail({
        to: row.email,
        ...secretSantaEmail({
          recipientName: row.user?.name ?? 'there',
          giftFor: recipient.name,
          teamName,
          gameName: game.name,
        }),
      });
      // Local development logs the message when SendGrid is not configured; that still counts as sent.
      const ok = Boolean(result?.delivered || result?.dryRun);
      await row.update({ emailStatus: ok ? 'sent' : 'failed' });
    } catch {
      await row.update({ emailStatus: 'failed' });
    }
  }
}

export async function sendDraw(organizationId, drawId, sendEmail) {
  const game = await findGame(organizationId, drawId);
  if (game.status !== 'shuffled') throw ApiError.badRequest('Shuffle the draw before releasing it');
  const team = await findTeam(organizationId, game.teamId);
  const participants = await loadParticipants(game.id);
  if (participants.some((row) => !row.assignedUserId || row.assignedUserId === row.userId)) {
    throw ApiError.badRequest('Shuffle the draw again before releasing it');
  }
  if (sendEmail) await deliver(game, team.name, participants);
  else {
    for (const row of participants) await row.update({ emailStatus: 'skipped' });
  }
  await game.update({ status: 'sent', sentAt: new Date(), emailMembers: Boolean(sendEmail) });
  await notifyUsers({
    userIds: participants.map((row) => row.userId),
    actorId: null,
    type: 'secret_santa',
    title: 'Your Secret Santa match is ready',
    body: `Open Secret Santa to reveal who you are gifting for ${team.name}.`,
    link: '/secret-santa',
    email: false,
  });
  return adminDraw(game);
}

export async function resendFailed(organizationId, drawId) {
  const game = await findGame(organizationId, drawId);
  if (game.status !== 'sent') throw ApiError.badRequest('Release the draw before emailing matches');
  const team = await findTeam(organizationId, game.teamId);
  const waiting = (await loadParticipants(game.id)).filter((row) => row.emailStatus !== 'sent');
  await deliver(game, team.name, waiting);
  await game.update({ emailMembers: true });
  return adminDraw(game);
}

/** Records that this person opened and confirmed their own match. */
export async function confirmMatch(organizationId, userId, drawId) {
  const game = await findGame(organizationId, drawId);
  if (!['sent', 'closed'].includes(game.status)) throw ApiError.badRequest('This draw has not been released yet');
  const row = await SecretSantaParticipant.findOne({ where: { gameId: game.id, userId } });
  if (!row) throw ApiError.notFound('You are not in this Secret Santa draw');
  if (!row.confirmedAt) await row.update({ confirmedAt: new Date() });
  const mine = await listMyDraws(organizationId, userId);
  return mine.draws.find((draw) => draw.id === game.id);
}

export async function closeDraw(organizationId, drawId) {
  const game = await findGame(organizationId, drawId);
  if (game.status !== 'sent') throw ApiError.badRequest('Only a released draw can be closed');
  await game.update({ status: 'closed', closedAt: new Date() });
  return adminDraw(game);
}

/** Removes a closed draw and its response log. Open draws stay until they are closed. */
export async function removeHistory(organizationId, drawId) {
  const game = await findGame(organizationId, drawId);
  if (game.status !== 'closed') throw ApiError.badRequest('Only a closed draw can be removed from history');
  await SecretSantaParticipant.destroy({ where: { gameId: game.id } });
  await game.destroy();
  return { id: game.id };
}

/** Draws this person is in. The match is included only after the admin releases it. */
export async function listMyDraws(organizationId, userId) {
  const rows = await SecretSantaParticipant.findAll({
    where: { userId },
    include: [
      {
        model: SecretSantaGame,
        as: 'game',
        where: { organizationId, status: { [Op.in]: ['shuffled', 'sent', 'closed'] } },
        include: [{ model: Team, as: 'team', attributes: ['id', 'name'] }],
      },
      { model: User, as: 'assigned', attributes: ['id', 'name', 'avatarColor', 'avatarUrl'] },
    ],
    order: [[{ model: SecretSantaGame, as: 'game' }, 'updatedAt', 'DESC']],
  });
  return {
    draws: rows.map((row) => {
      const released = ['sent', 'closed'].includes(row.game.status);
      return {
        id: row.game.id,
        name: row.game.name,
        status: row.game.status,
        sentAt: row.game.sentAt,
        teamName: row.game.team?.name ?? 'Team',
        confirmedAt: row.confirmedAt,
        giftFor:
          released && row.assigned
            ? { id: row.assigned.id, name: row.assigned.name, avatarColor: row.assigned.avatarColor, avatarUrl: row.assigned.avatarUrl }
            : null,
      };
    }),
  };
}

/** Removes draws when their team is deleted. */
export async function deleteDrawsForTeam(teamId) {
  const games = await SecretSantaGame.findAll({ where: { teamId }, attributes: ['id'], raw: true });
  const ids = games.map((game) => game.id);
  if (!ids.length) return;
  await SecretSantaParticipant.destroy({ where: { gameId: { [Op.in]: ids } } });
  await SecretSantaGame.destroy({ where: { id: { [Op.in]: ids } } });
}

/** Removes every draw in an organization. */
export async function deleteDrawsForOrganization(organizationId, transaction) {
  const games = await SecretSantaGame.findAll({ where: { organizationId }, attributes: ['id'], raw: true, transaction });
  const ids = games.map((game) => game.id);
  if (!ids.length) return;
  await SecretSantaParticipant.destroy({ where: { gameId: { [Op.in]: ids } }, transaction });
  await SecretSantaGame.destroy({ where: { id: { [Op.in]: ids } }, transaction });
}
