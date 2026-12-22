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
