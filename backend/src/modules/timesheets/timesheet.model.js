import { DataTypes, Model } from 'sequelize';
import { sequelize } from '../../database/connection.js';

/** draft → submitted → approved, or submitted → rejected (sent back to edit) / withdrawn back to draft. */
export const TIMESHEET_STATUSES = ['draft', 'submitted', 'approved', 'rejected'];

/** One person's week of work (Monday start), submitted to a manager and rolled up for HR. */
export class Timesheet extends Model {}

Timesheet.init(
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    organizationId: { type: DataTypes.UUID, allowNull: false },
    userId: { type: DataTypes.UUID, allowNull: false },
    /** The Monday of the week (YYYY-MM-DD). */
    weekStart: { type: DataTypes.DATEONLY, allowNull: false },
    status: { type: DataTypes.STRING(12), allowNull: false, defaultValue: 'draft' },
    /** [{ day: 0-6 (Mon = 0), projectId, project, activity, start, end, minutes, note }] */
    entries: { type: DataTypes.JSON, allowNull: false, defaultValue: [] },
    totalMinutes: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    note: { type: DataTypes.STRING(500), allowNull: true },
    submittedAt: { type: DataTypes.DATE, allowNull: true },
    reviewedById: { type: DataTypes.UUID, allowNull: true },
    reviewedAt: { type: DataTypes.DATE, allowNull: true },
    reviewNote: { type: DataTypes.STRING(500), allowNull: true },
  },
  {
    sequelize,
    modelName: 'Timesheet',
    tableName: 'timesheets',
    indexes: [
      { unique: true, fields: ['user_id', 'week_start'] },
      { fields: ['organization_id', 'week_start'] },
      { fields: ['organization_id', 'status'] },
    ],
  },
);
