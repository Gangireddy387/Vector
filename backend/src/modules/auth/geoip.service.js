import net from 'node:net';
import { config } from '../../config/index.js';

const CACHE_MS = 24 * 60 * 60 * 1000;
const RETRY_AFTER_FAILURE_MS = 10 * 60 * 1000;
const CACHE_SIZE = 500;

/** Plain address: no brackets, zone or IPv4-in-IPv6 prefix (`::ffff:1.2.3.4` becomes `1.2.3.4`). */
export function normalizeIp(raw) {
  let ip = String(raw ?? '').trim();
  if (!ip) return null;
  if (ip.startsWith('[') && ip.includes(']')) ip = ip.slice(1, ip.indexOf(']'));
  ip = ip.split('%')[0];
  if (/^::ffff:\d+\.\d+\.\d+\.\d+$/i.test(ip)) ip = ip.slice(7);
  return net.isIP(ip) ? ip : null;
}

/**
 * What kind of address this is: `loopback` (this same computer), `private` (home / office network, not reachable from
 * the internet) or `public`. `null` when it is not an address at all.
 */
export function ipKind(raw) {
  const ip = normalizeIp(raw);
  if (!ip) return null;
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    if (a === 127) return 'loopback';
    if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return 'private';
    if ((a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127) || a === 0) return 'private';
    return 'public';
  }
  const lower = ip.toLowerCase();
  if (lower === '::1') return 'loopback';
  if (lower === '::') return null;
  if (/^f[cd]/.test(lower) || /^fe[89ab]/.test(lower)) return 'private';
  return 'public';
}

const cache = new Map();
const failures = new Map();
const inflight = new Map();

function remember(key, value) {
  if (cache.size >= CACHE_SIZE) cache.delete(cache.keys().next().value);
  cache.set(key, { at: Date.now(), value });
}

async function fetchLocation(ip) {
  const response = await fetch(`https://ipwho.is/${ip ? encodeURIComponent(ip) : ''}`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(config.geoip.timeoutMs),
  });
  const data = await response.json();
  if (!response.ok || data?.success === false || !data?.ip) throw new Error(data?.message ?? `lookup failed (${response.status})`);
  const latitude = Number(data.latitude);
  const longitude = Number(data.longitude);
  const asn = data.connection?.asn;
  return {
    ip: normalizeIp(data.ip),
    city: data.city || null,
    region: data.region || null,
    regionCode: data.region_code || null,
    country: data.country || null,
    countryCode: data.country_code || null,
    continent: data.continent || null,
    postal: data.postal || null,
    latitude: Number.isFinite(latitude) ? latitude : null,
    longitude: Number.isFinite(longitude) ? longitude : null,
    timezone: data.timezone?.id || null,
    isp: data.connection?.isp || data.connection?.org || null,
    networkOrg: data.connection?.org || null,
    asn: asn === 0 || asn ? String(asn) : null,
  };
}

/**
 * Approximate whereabouts of a public IP address (city, country, network, time zone), or `null` when the lookup is off,
 * fails or times out. With no address, looks up the address this server itself reaches the internet from; on a
 * development computer that is the developer's own public address.
 */
export async function lookupLocation(ip = null) {
  if (!config.geoip.enabled) return null;
  const key = ip ?? 'self';
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < (ip ? CACHE_MS : 60 * 60 * 1000)) return cached.value;
  const failedAt = failures.get(key);
  if (failedAt && Date.now() - failedAt < RETRY_AFTER_FAILURE_MS) return null;
  if (inflight.has(key)) return inflight.get(key);

  const request = fetchLocation(ip)
    .then((value) => {
      failures.delete(key);
      remember(key, value);
      return value;
    })
    .catch((error) => {
      failures.set(key, Date.now());
      console.warn(`[geoip] could not look up ${ip ?? 'this server'}: ${error.message}`);
      return null;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, request);
  return request;
}

const placeCache = new Map();

function text(value, max) {
  const trimmed = String(value ?? '').trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

/**
 * Turns device coordinates into a street address with OpenStreetMap. `null` when the lookup is off, fails or times out.
 * Coordinates are rounded to about 10 metres before they are sent or cached.
 */
export async function reverseGeocode(latitude, longitude) {
  if (!config.geoip.enabled) return null;
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  const cached = placeCache.get(key);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.value;

  try {
    const url = new URL('https://nominatim.openstreetmap.org/reverse');
    url.searchParams.set('format', 'jsonv2');
    url.searchParams.set('lat', lat.toFixed(6));
    url.searchParams.set('lon', lng.toFixed(6));
    url.searchParams.set('zoom', '18');
    url.searchParams.set('addressdetails', '1');
    const response = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'Vector session location' },
      signal: AbortSignal.timeout(config.geoip.timeoutMs),
    });
    const data = await response.json();
    if (!response.ok || !data || data.error) throw new Error(data?.error ?? `lookup failed (${response.status})`);
    const address = data.address ?? {};
    const value = {
      place: text(data.display_name, 300),
      street: text([address.house_number, address.road].filter(Boolean).join(' '), 160),
      locality: text(address.suburb || address.neighbourhood || address.quarter || address.city_district, 120),
      city: text(address.city || address.town || address.village || address.municipality || address.county, 100),
      region: text(address.state || address.region, 100),
      postal: text(address.postcode, 20),
      country: text(address.country, 100),
      countryCode: text(address.country_code, 2)?.toUpperCase() ?? null,
    };
    if (placeCache.size >= CACHE_SIZE) placeCache.delete(placeCache.keys().next().value);
    placeCache.set(key, { at: Date.now(), value });
    return value;
  } catch (error) {
    console.warn(`[geoip] could not name ${key}: ${error.message}`);
    return null;
  }
}

/** For tests. */
export function resetGeoipCache() {
  cache.clear();
  failures.clear();
  inflight.clear();
  placeCache.clear();
}
