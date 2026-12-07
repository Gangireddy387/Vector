/** Reads a browser's `User-Agent` into something a person recognises: "Chrome 126 on Windows 10/11". */

const BROWSERS = [
  ['Edge', /Edg(?:e|A|iOS)?\/([\d.]+)/],
  ['Opera', /OPR\/([\d.]+)/],
  ['Samsung Internet', /SamsungBrowser\/([\d.]+)/],
  ['Firefox', /(?:Firefox|FxiOS)\/([\d.]+)/],
  ['Chrome', /(?:Chrome|CriOS)\/([\d.]+)/],
  ['Safari', /Version\/([\d.]+).*Safari\//],
];

const WINDOWS_VERSIONS = { '10.0': '10/11', '6.3': '8.1', '6.2': '8', '6.1': '7' };

function detectSystem(ua) {
  const windows = /Windows NT ([\d.]+)/.exec(ua);
  if (windows) return { name: 'Windows', version: WINDOWS_VERSIONS[windows[1]] ?? null };
  const android = /Android ([\d.]+)/.exec(ua);
  if (android) return { name: 'Android', version: android[1] };
  if (/Android/.test(ua)) return { name: 'Android', version: null };
  const ios = /(?:iPhone|CPU) OS ([\d_]+)/.exec(ua);
  if (ios) return { name: 'iOS', version: ios[1].replace(/_/g, '.') };
  if (/iPhone|iPad|iPod/.test(ua)) return { name: 'iOS', version: null };
  // Apple freezes the version in the browser string, so it would be wrong to show it.
  if (/Mac OS X|Macintosh/.test(ua)) return { name: 'macOS', version: null };
  if (/CrOS/.test(ua)) return { name: 'ChromeOS', version: null };
  if (/Linux|X11/.test(ua)) return { name: 'Linux', version: null };
  return { name: null, version: null };
}

function detectDeviceType(ua) {
  if (/iPad|Tablet|PlayBook|Silk/.test(ua)) return 'tablet';
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? 'mobile' : 'tablet';
  if (/iPhone|iPod|Mobi/.test(ua)) return 'mobile';
  return ua ? 'desktop' : 'unknown';
}

/** Every part is `null` when it cannot be told, so callers decide what to show. */
export function parseUserAgent(userAgent) {
  const ua = String(userAgent ?? '');
  let browser = null;
  let browserVersion = null;
  for (const [name, pattern] of BROWSERS) {
    const match = pattern.exec(ua);
    if (match) {
      browser = name;
      browserVersion = match[1].split('.')[0];
      break;
    }
  }
  const system = detectSystem(ua);
  return {
    browser,
    browserVersion,
    os: system.name,
    osVersion: system.version,
    deviceType: detectDeviceType(ua),
  };
}

/** "Chrome on Windows"; "Unknown device" when nothing is recognised. */
export function describeDevice(userAgent) {
  const { browser, os } = parseUserAgent(userAgent);
  if (browser && os) return `${browser} on ${os}`;
  return browser ?? os ?? 'Unknown device';
}
