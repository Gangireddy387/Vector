import { Router } from 'express';
import multer from 'multer';
import { validate } from '../../shared/middleware/validate.js';
import { requireFeature } from '../plans/plan.service.js';
import * as controller from './attendance.controller.js';
import {
  calendarQuery,
  createHolidayBody,
  dailyQuery,
  idParams,
  importHolidaysBody,
  listLateRequestsQuery,
  listRegularizationsQuery,
  onlineHolidaysQuery,
  payrollQuery,
  periodParams,
  punchInBody,
  punchOutBody,
  recordParams,
  rejectBody,
  lateReasonBody,
  requestLeaveBody,
  requestRegularizationBody,
  saveRecordBody,
  settingsBody,
  updateHolidayBody,
  yearQuery,
  leaveAwayQuery,
  leaveBalanceQuery,
  leavePreviewQuery,
  listLeaveQuery,
} from './attendance.validation.js';
import { requireHr } from './hr-access.js';

const router = Router();
const feature = requireFeature('attendance');
const holidayUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

// What the signed-in person may do here (also used by Timesheets, so it is not plan-gated).
router.get('/hr/access', controller.access);

// Shared rules: both Attendance and Timesheets read them, so they are not plan-gated.
router.get('/attendance/settings', controller.getSettings);
router.put('/attendance/settings', requireHr, validate({ body: settingsBody }), controller.updateSettings);
router.get('/attendance/holidays', validate({ query: yearQuery }), controller.listHolidays);
router.get('/attendance/holidays/countries', requireHr, controller.holidayCountries);
router.get('/attendance/holidays/online', requireHr, validate({ query: onlineHolidaysQuery }), controller.onlineHolidays);
router.post('/attendance/holidays/parse', requireHr, holidayUpload.single('file'), controller.parseHolidayUpload);
router.post('/attendance/holidays/import', requireHr, validate({ body: importHolidaysBody }), controller.importHolidays);
router.post('/attendance/holidays', requireHr, validate({ body: createHolidayBody }), controller.createHoliday);
router.patch('/attendance/holidays/:id', requireHr, validate({ params: idParams, body: updateHolidayBody }), controller.updateHoliday);
router.delete('/attendance/holidays/:id', requireHr, validate({ params: idParams }), controller.removeHoliday);

// Everyone: punch and view your own month.
router.get('/attendance/today', feature, controller.today);
router.post('/attendance/punch-in', feature, validate({ body: punchInBody }), controller.punchIn);
router.post('/attendance/punch-out', feature, validate({ body: punchOutBody }), controller.punchOut);
router.get('/attendance/calendar', feature, validate({ query: calendarQuery }), controller.calendar);

// Corrections: ask, then a lead / department head / HR decides.
router.get('/attendance/regularizations', feature, validate({ query: listRegularizationsQuery }), controller.listRegularizations);
router.post('/attendance/regularizations', feature, validate({ body: requestRegularizationBody }), controller.requestRegularization);
router.post('/attendance/late-reason', feature, validate({ body: lateReasonBody }), controller.submitLateReason);
router.get('/attendance/late-requests', feature, requireHr, validate({ query: listLateRequestsQuery }), controller.listLateRequests);
router.post('/attendance/late-requests/:id/approve', feature, requireHr, validate({ params: idParams, body: rejectBody }), controller.approveLateRequest);
router.post('/attendance/late-requests/:id/reject', feature, requireHr, validate({ params: idParams, body: rejectBody }), controller.rejectLateRequest);
router.post('/attendance/regularizations/:id/cancel', feature, validate({ params: idParams }), controller.cancelRegularization);
router.post('/attendance/regularizations/:id/approve', feature, validate({ params: idParams }), controller.approveRegularization);
router.post('/attendance/regularizations/:id/reject', feature, validate({ params: idParams, body: rejectBody }), controller.rejectRegularization);

// Leave: ask, then a lead / department head / HR decides. Approval writes the days onto attendance.
router.get('/attendance/leave', feature, validate({ query: listLeaveQuery }), controller.listLeave);
router.get('/attendance/leave/balance', feature, validate({ query: leaveBalanceQuery }), controller.leaveBalance);
router.get('/attendance/leave/preview', feature, validate({ query: leavePreviewQuery }), controller.previewLeave);
router.get('/attendance/leave/away', feature, validate({ query: leaveAwayQuery }), controller.listAway);
router.post('/attendance/leave', feature, validate({ body: requestLeaveBody }), controller.requestLeave);
router.post('/attendance/leave/:id/cancel', feature, validate({ params: idParams }), controller.cancelLeave);
router.post('/attendance/leave/:id/approve', feature, validate({ params: idParams }), controller.approveLeave);
router.post('/attendance/leave/:id/reject', feature, validate({ params: idParams, body: rejectBody }), controller.rejectLeave);

// People you review (HR: everyone): the day's register.
router.get('/attendance/daily', feature, validate({ query: dailyQuery }), controller.daily);

// HR only.
router.put('/attendance/records', feature, requireHr, validate({ body: saveRecordBody }), controller.saveRecord);
router.delete('/attendance/records/:recordId', feature, requireHr, validate({ params: recordParams }), controller.removeRecord);
router.get('/attendance/periods', feature, requireHr, validate({ query: yearQuery }), controller.listPeriods);
router.post('/attendance/periods/:year/:month/close', feature, requireHr, validate({ params: periodParams }), controller.closePeriod);
router.post('/attendance/periods/:year/:month/reopen', feature, requireHr, validate({ params: periodParams }), controller.reopenPeriod);
router.get('/attendance/payroll-summary', feature, requireHr, validate({ query: payrollQuery }), controller.payrollSummary);

export default router;
