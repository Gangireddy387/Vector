import { selfContext } from '../attendance/attendance.service.js';
import * as service from './timesheet.service.js';

export const week = async (req, res) => res.json(await service.getWeek(await selfContext(req), req.filters.weekStart));
export const saveWeek = async (req, res) => res.json({ timesheet: await service.saveWeek(await selfContext(req), req.body) });
export const submitWeek = async (req, res) => res.json({ timesheet: await service.saveWeek(await selfContext(req), req.body, { submit: true }) });
export const withdraw = async (req, res) => res.json({ timesheet: await service.withdraw({ user: req.user }, req.params.id) });
export const list = async (req, res) => res.json({ timesheets: await service.listTimesheets(req, req.filters) });
export const get = async (req, res) => res.json({ timesheet: await service.getTimesheet(req, req.params.id) });
export const board = async (req, res) => res.json(await service.board(req, req.filters));
export const approve = async (req, res) => res.json({ timesheet: await service.approve(req, req.params.id) });
export const reject = async (req, res) => res.json({ timesheet: await service.reject(req, req.params.id, req.body) });
export const remind = async (req, res) => res.json(await service.remind(req, req.body));
