import { Router } from 'express';
import { validate } from '../../shared/middleware/validate.js';
import { requireFeature } from '../plans/plan.service.js';
import * as controller from './timesheet.controller.js';
import { idParams, listQuery, rejectBody, remindBody, saveWeekBody, weekQuery } from './timesheet.validation.js';

const router = Router();
const feature = requireFeature('timesheets');

// Your own week. These come before `/timesheets/:id` so "week" is never read as an id.
router.get('/timesheets/week', feature, validate({ query: weekQuery }), controller.week);
router.put('/timesheets/week', feature, validate({ body: saveWeekBody }), controller.saveWeek);
router.post('/timesheets/week/submit', feature, validate({ body: saveWeekBody }), controller.submitWeek);

// Reviewing: your team's sheets (HR: everyone's).
router.get('/timesheets/board', feature, validate({ query: weekQuery }), controller.board);
router.post('/timesheets/remind', feature, validate({ body: remindBody }), controller.remind);
router.get('/timesheets', feature, validate({ query: listQuery }), controller.list);
router.get('/timesheets/:id', feature, validate({ params: idParams }), controller.get);
router.post('/timesheets/:id/withdraw', feature, validate({ params: idParams }), controller.withdraw);
router.post('/timesheets/:id/approve', feature, validate({ params: idParams }), controller.approve);
router.post('/timesheets/:id/reject', feature, validate({ params: idParams, body: rejectBody }), controller.reject);

export default router;
