import { DataTypes, Model } from 'sequelize';
import { sequelize } from '../../database/connection.js';

/** One Secret Santa draw for a team. Only one draw may be open (draft, shuffled or sent) at a time. */
export class SecretSantaGame extends Model {}

SecretSantaGame.init(
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    organizationId: { type: DataTypes.UUID, allowNull: false },
    teamId: { type: DataTypes.UUID, allowNull: false },
    name: { type: DataTypes.STRING(80), allowNull: false, defaultValue: 'Secret Santa' },
    /** draft: people chosen. shuffled: pairs made, not released. sent: released to members. closed: finished. */
    status: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'draft' },
    createdById: { type: DataTypes.UUID, allowNull: true },
    /** Admin choice when the draw was released. */
    emailMembers: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    sentAt: { type: DataTypes.DATE, allowNull: true },
    closedAt: { type: DataTypes.DATE, allowNull: true },
  },
  {
    sequelize,
    modelName: 'SecretSantaGame',
    tableName: 'secret_santa_games',
    indexes: [{ fields: ['organization_id', 'team_id'] }],
  },
);

/** One yearly Secret Santa for the organization. The admin sets the draw date and time. */
export class SecretSantaSeason extends Model {}

SecretSantaSeason.init(
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    organizationId: { type: DataTypes.UUID, allowNull: false },
    year: { type: DataTypes.INTEGER, allowNull: false },
    /** Instant of the draw, stored in UTC. */
    drawAt: { type: DataTypes.DATE, allowNull: false },
    /** Time zone the admin used when choosing the date and time. */
    timezone: { type: DataTypes.STRING(64), allowNull: false, defaultValue: 'UTC' },
    scheduledById: { type: DataTypes.UUID, allowNull: true },
    /** Chosen when the draw is scheduled. At the draw time, matches are emailed or opened in the app. */
    emailMembers: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    endedAt: { type: DataTypes.DATE, allowNull: true },
  },
  {
    sequelize,
    modelName: 'SecretSantaSeason',
    tableName: 'secret_santa_seasons',
    indexes: [{ unique: true, fields: ['organization_id', 'year'] }],
  },
);

/** One person in a draw, the email used, and who they gift. */
export class SecretSantaParticipant extends Model {}

SecretSantaParticipant.init(
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    gameId: { type: DataTypes.UUID, allowNull: false },
    userId: { type: DataTypes.UUID, allowNull: false },
    email: { type: DataTypes.STRING(255), allowNull: false },
    assignedUserId: { type: DataTypes.UUID, allowNull: true },
    /** pending until release; then sent, failed, or skipped when the admin released without email. */
    emailStatus: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'pending' },
    /** Set when this person confirms they have seen their match. */
    confirmedAt: { type: DataTypes.DATE, allowNull: true },
  },
  {
    sequelize,
    modelName: 'SecretSantaParticipant',
    tableName: 'secret_santa_participants',
    indexes: [{ unique: true, fields: ['game_id', 'user_id'] }, { fields: ['user_id'] }],
  },
);
