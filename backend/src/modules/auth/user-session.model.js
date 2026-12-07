import { DataTypes, Model } from 'sequelize';
import { sequelize } from '../../database/connection.js';

/**
 * One row per sign-in (browser or device). The access token carries the row's id as `sid`, so a single device can be
 * signed out without touching the others. Tokens issued before this existed have no `sid` and are not listed.
 */
export class UserSession extends Model {}

UserSession.init(
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    userId: { type: DataTypes.UUID, allowNull: false },
    /** Raw `User-Agent`, trimmed; turned into "Chrome 126 on Windows" when listed. */
    userAgent: { type: DataTypes.STRING(200), allowNull: true },
    /** The address the API received the sign-in from ("system IP"): this computer, a local network, or the internet. */
    ip: { type: DataTypes.STRING(80), allowNull: true },
    /** The address the device reaches the internet from. Equals `ip` when that is already public. */
    publicIp: { type: DataTypes.STRING(80), allowNull: true },
    /** Approximate whereabouts of `publicIp`, from a GeoIP lookup. */
    city: { type: DataTypes.STRING(100), allowNull: true },
    region: { type: DataTypes.STRING(100), allowNull: true },
    country: { type: DataTypes.STRING(100), allowNull: true },
    countryCode: { type: DataTypes.STRING(2), allowNull: true },
    timezone: { type: DataTypes.STRING(60), allowNull: true },
    /** Internet provider / network owner of `publicIp`. */
    isp: { type: DataTypes.STRING(160), allowNull: true },
    /** Set once the location has been looked up, so it is not asked for again. */
    geoCheckedAt: { type: DataTypes.DATE, allowNull: true },
    /** How this sign-in started: password / google / microsoft / oidc. */
    method: { type: DataTypes.STRING(24), allowNull: true },
    lastActiveAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    /** When the access token for this session stops working anyway. */
    expiresAt: { type: DataTypes.DATE, allowNull: false },
    revokedAt: { type: DataTypes.DATE, allowNull: true },
  },
  {
    sequelize,
    modelName: 'UserSession',
    tableName: 'user_sessions',
    indexes: [{ fields: ['user_id'] }],
  },
);
