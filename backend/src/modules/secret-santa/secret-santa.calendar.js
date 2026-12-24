import { CalendarEvent, Organization, OrganizationMember, User } from '../../database/models.js';
import { localDateTime } from '../../shared/utils/timezone.js';
import { entitlementsFor, withPlan } from '../plans/plan.service.js';

const HOUR_MS = 60 * 60 * 1000;

async function calendarEnabled(organizationId) {
  const organization = await Organization.findByPk(organizationId, { include: withPlan() });
  return Boolean(entitlementsFor(organization).features.calendar);
}

function slotFor(user, drawAt) {
  const start = localDateTime(user.timezone, drawAt);
  const endInstant = new Date(drawAt.getTime() + HOUR_MS);
  const end = localDateTime(user.timezone, endInstant);
  return {
    date: start.date,
    startTime: start.time,
    endTime: end.date === start.date && end.time > start.time ? end.time : '23:59',
  };
}

/** Puts the yearly draw on every active member's calendar, in that person's own time zone. */
export async function syncSeasonCalendar(season) {
  if (season.endedAt || !(await calendarEnabled(season.organizationId))) {
    await removeSeasonCalendar(season.id);
    return;
  }
  const memberships = await OrganizationMember.findAll({
    where: { organizationId: season.organizationId, status: 'active' },
    include: [{ model: User, as: 'user', attributes: ['id', 'timezone'] }],
  });
  const existing = await CalendarEvent.findAll({ where: { secretSantaSeasonId: season.id } });
  const byOwner = new Map(existing.map((event) => [event.ownerId, event]));
  const keep = new Set();
  const status = season.endedAt ? 'done' : 'planned';

  for (const membership of memberships) {
    const user = membership.user;
    if (!user) continue;
    keep.add(user.id);
    const slot = slotFor(user, season.drawAt);
    const values = {
      organizationId: season.organizationId,
      ownerId: user.id,
      title: 'Secret Santa draw',
      description: `Yearly Secret Santa ${season.year}. Open Secret Santa at this time.`,
      date: slot.date,
      allDay: false,
      startTime: slot.startTime,
      endTime: slot.endTime,
      category: 'other',
      location: null,
      projectId: null,
      status,
      completedAt: season.endedAt,
      seriesId: null,
      meetingId: null,
      issueId: null,
      secretSantaSeasonId: season.id,
    };
    const current = byOwner.get(user.id);
    if (current) await current.update(values);
    else await CalendarEvent.create(values);
  }

  const stale = existing.filter((event) => !keep.has(event.ownerId)).map((event) => event.id);
  if (stale.length) await CalendarEvent.destroy({ where: { id: stale } });
}

export async function removeSeasonCalendar(seasonId) {
  await CalendarEvent.destroy({ where: { secretSantaSeasonId: seasonId } });
}
