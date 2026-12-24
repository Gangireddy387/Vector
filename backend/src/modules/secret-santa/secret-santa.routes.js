import { Router } from 'express';
import { requireOrganizationAdmin } from '../../shared/middleware/authenticate.js';
import { validate } from '../../shared/middleware/validate.js';
import * as service from './secret-santa.service.js';
import { createDrawSchema, drawIdParams, participantsSchema, scheduleSeasonSchema } from './secret-santa.validation.js';

const router = Router();
const admin = requireOrganizationAdmin;

router.get('/secret-santa/season', async (req, res) => {
  res.json(await service.getSeasonState(req.organization.id, { isAdmin: req.organizationRole === 'admin' }));
});

router.put('/secret-santa/schedule', admin, validate({ body: scheduleSeasonSchema }), async (req, res) => {
  res.json(await service.scheduleSeason(req.organization.id, req.user, req.body));
});

router.post('/secret-santa/schedule/end', admin, async (req, res) => {
  res.json(await service.endSeason(req.organization.id));
});

router.get('/secret-santa/me', async (req, res) => {
  res.json(await service.listMyDraws(req.organization.id, req.user.id));
});

router.get('/secret-santa/admin', admin, async (req, res) => {
  res.json(await service.listAdminOverview(req.organization.id));
});

router.post('/secret-santa/draws', admin, validate({ body: createDrawSchema }), async (req, res) => {
  res.status(201).json(await service.createDraw(req.organization.id, req.user.id, req.body));
});

router.get('/secret-santa/draws/:drawId', admin, validate({ params: drawIdParams }), async (req, res) => {
  res.json(await service.getAdminDraw(req.organization.id, req.params.drawId));
});

router.put('/secret-santa/draws/:drawId/participants', admin, validate({ params: drawIdParams, body: participantsSchema }), async (req, res) => {
  res.json(await service.setParticipants(req.organization.id, req.params.drawId, req.body.userIds));
});

router.post('/secret-santa/draws/:drawId/shuffle', admin, validate({ params: drawIdParams }), async (req, res) => {
  res.json(await service.shuffleDraw(req.organization.id, req.params.drawId));
});

router.post('/secret-santa/draws/:drawId/send', admin, validate({ params: drawIdParams }), async (req, res) => {
  const season = await service.getSeasonState(req.organization.id, { isAdmin: true });
  res.json(await service.sendDraw(req.organization.id, req.params.drawId, Boolean(season.season?.emailMembers)));
});

router.post('/secret-santa/draws/:drawId/confirm', validate({ params: drawIdParams }), async (req, res) => {
  res.json(await service.confirmMatch(req.organization.id, req.user.id, req.params.drawId));
});

router.post('/secret-santa/draws/:drawId/resend', admin, validate({ params: drawIdParams }), async (req, res) => {
  res.json(await service.resendFailed(req.organization.id, req.params.drawId));
});

router.post('/secret-santa/draws/:drawId/close', admin, validate({ params: drawIdParams }), async (req, res) => {
  res.json(await service.closeDraw(req.organization.id, req.params.drawId));
});

router.delete('/secret-santa/draws/:drawId', admin, validate({ params: drawIdParams }), async (req, res) => {
  res.json(await service.removeHistory(req.organization.id, req.params.drawId));
});

export default router;
