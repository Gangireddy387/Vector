import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { config } from '../src/config/index.js';
import { ipKind, lookupLocation, normalizeIp, resetGeoipCache, reverseGeocode } from '../src/modules/auth/geoip.service.js';
import { thisComputerAddresses, thisComputerIp } from '../src/modules/auth/local-network.js';
import { describeDevice, parseUserAgent } from '../src/modules/auth/user-agent.js';

const CHROME_WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const EDGE_WINDOWS = `${CHROME_WINDOWS} Edg/126.0.2592.81`;
const SAFARI_IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const CHROME_ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const FIREFOX_LINUX = 'Mozilla/5.0 (X11; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0';
const SAFARI_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';

describe('parseUserAgent', () => {
  it('reads browser, system and device type', () => {
    assert.deepEqual(parseUserAgent(CHROME_WINDOWS), {
      browser: 'Chrome',
      browserVersion: '126',
      os: 'Windows',
      osVersion: '10/11',
      deviceType: 'desktop',
    });
    assert.deepEqual(parseUserAgent(SAFARI_IPHONE), {
      browser: 'Safari',
      browserVersion: '17',
      os: 'iOS',
      osVersion: '17.5',
      deviceType: 'mobile',
    });
    assert.deepEqual(parseUserAgent(CHROME_ANDROID), {
      browser: 'Chrome',
      browserVersion: '126',
      os: 'Android',
      osVersion: '14',
      deviceType: 'mobile',
    });
    assert.equal(parseUserAgent(FIREFOX_LINUX).browser, 'Firefox');
    assert.equal(parseUserAgent(FIREFOX_LINUX).os, 'Linux');
    assert.equal(parseUserAgent(SAFARI_MAC).os, 'macOS');
    assert.equal(parseUserAgent(SAFARI_MAC).osVersion, null, 'Apple freezes the version in the string, so none is shown');
  });

  it('tells Edge from Chrome and a phone from a tablet', () => {
    assert.equal(parseUserAgent(EDGE_WINDOWS).browser, 'Edge');
    assert.equal(parseUserAgent('Mozilla/5.0 (Linux; Android 13; SM-X700) Chrome/120.0 Safari/537.36').deviceType, 'tablet');
    assert.equal(parseUserAgent('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) Version/17.0 Safari/604.1').deviceType, 'tablet');
  });

  it('copes with nothing at all', () => {
    assert.equal(describeDevice(''), 'Unknown device');
    assert.equal(describeDevice(null), 'Unknown device');
    assert.equal(describeDevice('node'), 'Unknown device');
    assert.equal(parseUserAgent(undefined).deviceType, 'unknown');
    assert.equal(describeDevice(CHROME_WINDOWS), 'Chrome on Windows');
  });
});

describe('addresses', () => {
  it('normalizes what the server hands over', () => {
    assert.equal(normalizeIp('::ffff:203.0.113.9'), '203.0.113.9');
    assert.equal(normalizeIp('[2001:db8::1]'), '2001:db8::1');
    assert.equal(normalizeIp(' 203.0.113.9 '), '203.0.113.9');
    assert.equal(normalizeIp('fe80::1%eth0'), 'fe80::1');
    assert.equal(normalizeIp('not an ip'), null);
    assert.equal(normalizeIp(''), null);
    assert.equal(normalizeIp(undefined), null);
  });

  it('knows this computer, a local network and the internet apart', () => {
    for (const ip of ['::1', '127.0.0.1', '::ffff:127.0.0.1']) assert.equal(ipKind(ip), 'loopback', ip);
    for (const ip of ['192.168.1.20', '10.0.0.5', '172.16.4.1', '172.31.255.1', '169.254.1.1', '100.64.0.1', 'fd12:3456::1', 'fe80::1']) {
      assert.equal(ipKind(ip), 'private', ip);
    }
    for (const ip of ['8.8.8.8', '172.32.0.1', '203.0.113.9', '2606:4700::1111']) assert.equal(ipKind(ip), 'public', ip);
    assert.equal(ipKind('::'), null);
    assert.equal(ipKind('nope'), null);
    assert.equal(ipKind(null), null);
  });
});

describe('this computer’s address', () => {
  const nic = (address, { internal = false, family = 'IPv4' } = {}) => ({ address, family, internal, netmask: '', mac: '', cidr: null });

  it('prefers the real network over virtual adapters and loopback', () => {
    const interfaces = {
      Loopback: [nic('127.0.0.1', { internal: true })],
      'vEthernet (WSL)': [nic('172.28.64.1')],
      VirtualBox: [nic('192.168.56.1')],
      'Wi-Fi': [nic('fe80::1', { family: 'IPv6' }), nic('192.168.1.23')],
    };
    assert.equal(thisComputerIp(interfaces), '192.168.1.23');
    assert.deepEqual(
      thisComputerAddresses(interfaces).map((entry) => entry.address),
      ['192.168.1.23', '192.168.56.1', '172.28.64.1'],
      'virtual ones come last; loopback and IPv6 are left out',
    );
  });

  it('prefers home ranges over other private ones, and ignores link-local addresses', () => {
    const interfaces = { eth0: [nic('10.1.2.3')], eth1: [nic('192.168.0.9')], eth2: [nic('169.254.9.9')] };
    assert.deepEqual(thisComputerAddresses(interfaces).map((entry) => entry.address), ['192.168.0.9', '10.1.2.3']);
  });

  it('accepts the numeric `family` older Node versions report, and gives null when offline', () => {
    assert.equal(thisComputerIp({ eth0: [nic('192.168.1.5', { family: 4 })] }), '192.168.1.5');
    assert.equal(thisComputerIp({ Loopback: [nic('127.0.0.1', { internal: true })] }), null);
    assert.equal(thisComputerIp({}), null);
  });
});

describe('lookupLocation', () => {
  const realFetch = globalThis.fetch;
  const wasEnabled = config.geoip.enabled;
  let calls;

  beforeEach(() => {
    resetGeoipCache();
    config.geoip.enabled = true;
    calls = [];
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    config.geoip.enabled = wasEnabled;
    resetGeoipCache();
  });

  const answer = (body, ok = true) => {
    globalThis.fetch = async (url) => {
      calls.push(String(url));
      return { ok, status: ok ? 200 : 500, json: async () => body };
    };
  };
  const HYDERABAD = {
    success: true,
    ip: '203.0.113.9',
    city: 'Hyderabad',
    region: 'Telangana',
    country: 'India',
    country_code: 'IN',
    continent: 'Asia',
    postal: '500001',
    region_code: 'TG',
    latitude: 17.385,
    longitude: 78.4867,
    timezone: { id: 'Asia/Kolkata' },
    connection: { asn: 55836, isp: 'Example Broadband', org: 'Example Org' },
  };

  it('returns city, country, time zone and network', async () => {
    answer(HYDERABAD);
    assert.deepEqual(await lookupLocation('203.0.113.9'), {
      ip: '203.0.113.9',
      city: 'Hyderabad',
      region: 'Telangana',
      regionCode: 'TG',
      country: 'India',
      countryCode: 'IN',
      continent: 'Asia',
      postal: '500001',
      latitude: 17.385,
      longitude: 78.4867,
      timezone: 'Asia/Kolkata',
      isp: 'Example Broadband',
      networkOrg: 'Example Org',
      asn: '55836',
    });
    assert.match(calls[0], /ipwho\.is\/203\.0\.113\.9$/);
  });

  it('asks for the server’s own address when none is given', async () => {
    answer(HYDERABAD);
    const own = await lookupLocation(null);
    assert.equal(own.ip, '203.0.113.9');
    assert.match(calls[0], /ipwho\.is\/$/);
  });

  it('asks once for the same address', async () => {
    answer(HYDERABAD);
    await Promise.all([lookupLocation('203.0.113.9'), lookupLocation('203.0.113.9')]);
    await lookupLocation('203.0.113.9');
    assert.equal(calls.length, 1);
  });

  it('gives null, and waits before retrying, when the lookup fails', async () => {
    answer({ success: false, message: 'Invalid IP address' });
    assert.equal(await lookupLocation('203.0.113.10'), null);
    assert.equal(await lookupLocation('203.0.113.10'), null);
    assert.equal(calls.length, 1, 'no hammering a failing service');
    globalThis.fetch = async () => {
      throw new Error('offline');
    };
    assert.equal(await lookupLocation('203.0.113.11'), null, 'a network error is not an exception');
  });

  it('does nothing when switched off', async () => {
    config.geoip.enabled = false;
    answer(HYDERABAD);
    assert.equal(await lookupLocation('203.0.113.9'), null);
    assert.equal(calls.length, 0, 'no address leaves the server');
  });
});

describe('reverseGeocode', () => {
  const realFetch = globalThis.fetch;
  const wasEnabled = config.geoip.enabled;
  let calls;

  beforeEach(() => {
    resetGeoipCache();
    config.geoip.enabled = true;
    calls = [];
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    config.geoip.enabled = wasEnabled;
    resetGeoipCache();
  });

  it('names a street, area, city and country', async () => {
    globalThis.fetch = async (url, options) => {
      calls.push({ url: String(url), agent: options?.headers?.['User-Agent'] });
      return {
        ok: true,
        status: 200,
        json: async () => ({
          display_name: 'Road Number 1, Banjara Hills, Hyderabad, Telangana, 500034, India',
          address: {
            house_number: '8',
            road: 'Road Number 1',
            suburb: 'Banjara Hills',
            city: 'Hyderabad',
            state: 'Telangana',
            postcode: '500034',
            country: 'India',
            country_code: 'in',
          },
        }),
      };
    };
    assert.deepEqual(await reverseGeocode(17.4156, 78.4347), {
      place: 'Road Number 1, Banjara Hills, Hyderabad, Telangana, 500034, India',
      street: '8 Road Number 1',
      locality: 'Banjara Hills',
      city: 'Hyderabad',
      region: 'Telangana',
      postal: '500034',
      country: 'India',
      countryCode: 'IN',
    });
    assert.match(calls[0].url, /nominatim\.openstreetmap\.org\/reverse/);
    assert.equal(calls[0].agent, 'Vector session location');
  });

  it('does nothing when switched off', async () => {
    config.geoip.enabled = false;
    globalThis.fetch = async () => {
      calls.push('called');
      return { ok: true, status: 200, json: async () => ({}) };
    };
    assert.equal(await reverseGeocode(17.4156, 78.4347), null);
    assert.equal(calls.length, 0);
  });
});
