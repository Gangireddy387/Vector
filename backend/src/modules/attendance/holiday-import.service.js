import AdmZip from 'adm-zip';
import { Op } from 'sequelize';
import { extractText } from 'unpdf';
import * as XLSX from 'xlsx';
import { OrgHoliday } from '../../database/models.js';
import { ApiError } from '../../shared/errors/api-error.js';
import { logWorkspaceAction } from '../workspace/workspace-audit.service.js';

const MONTHS = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

const FALLBACK_COUNTRIES = [
  { countryCode: 'IN', name: 'India' },
  { countryCode: 'US', name: 'United States' },
  { countryCode: 'GB', name: 'United Kingdom' },
  { countryCode: 'CA', name: 'Canada' },
  { countryCode: 'AU', name: 'Australia' },
  { countryCode: 'DE', name: 'Germany' },
  { countryCode: 'FR', name: 'France' },
  { countryCode: 'SG', name: 'Singapore' },
  { countryCode: 'AE', name: 'United Arab Emirates' },
  { countryCode: 'JP', name: 'Japan' },
  { countryCode: 'NL', name: 'Netherlands' },
  { countryCode: 'IE', name: 'Ireland' },
  { countryCode: 'NZ', name: 'New Zealand' },
  { countryCode: 'PH', name: 'Philippines' },
  { countryCode: 'BR', name: 'Brazil' },
  { countryCode: 'MX', name: 'Mexico' },
  { countryCode: 'ES', name: 'Spain' },
  { countryCode: 'IT', name: 'Italy' },
  { countryCode: 'SE', name: 'Sweden' },
  { countryCode: 'CH', name: 'Switzerland' },
];

/** Curated national & major public holidays for India (Nager.Date does not list IN). */
const INDIA_HOLIDAYS = {
  2025: [
    { date: '2025-01-01', name: 'New Year\'s Day', isOptional: true },
    { date: '2025-01-14', name: 'Makar Sankranti / Pongal', isOptional: false },
    { date: '2025-01-26', name: 'Republic Day', isOptional: false },
    { date: '2025-02-26', name: 'Maha Shivaratri', isOptional: true },
    { date: '2025-03-14', name: 'Holi', isOptional: false },
    { date: '2025-03-31', name: 'Id-ul-Fitr (Ramzan)', isOptional: false },
    { date: '2025-04-14', name: 'Dr. Ambedkar Jayanti', isOptional: true },
    { date: '2025-04-18', name: 'Good Friday', isOptional: false },
    { date: '2025-05-01', name: 'May Day / Labour Day', isOptional: false },
    { date: '2025-06-07', name: 'Bakrid / Eid al-Adha', isOptional: true },
    { date: '2025-08-15', name: 'Independence Day', isOptional: false },
    { date: '2025-08-27', name: 'Ganesh Chaturthi', isOptional: false },
    { date: '2025-10-02', name: 'Gandhi Jayanti & Dussehra', isOptional: false },
    { date: '2025-10-20', name: 'Diwali / Deepavali', isOptional: false },
    { date: '2025-11-05', name: 'Guru Nanak Jayanti', isOptional: true },
    { date: '2025-12-25', name: 'Christmas Day', isOptional: false },
  ],
  2026: [
    { date: '2026-01-01', name: 'New Year\'s Day', isOptional: true },
    { date: '2026-01-14', name: 'Makar Sankranti / Pongal', isOptional: false },
    { date: '2026-01-26', name: 'Republic Day', isOptional: false },
    { date: '2026-02-15', name: 'Maha Shivaratri', isOptional: true },
    { date: '2026-03-04', name: 'Holi', isOptional: false },
    { date: '2026-03-20', name: 'Id-ul-Fitr (Ramzan)', isOptional: false },
    { date: '2026-04-03', name: 'Good Friday', isOptional: false },
    { date: '2026-04-14', name: 'Dr. Ambedkar Jayanti', isOptional: true },
    { date: '2026-05-01', name: 'May Day / Labour Day', isOptional: false },
    { date: '2026-05-27', name: 'Bakrid / Eid al-Adha', isOptional: true },
    { date: '2026-08-15', name: 'Independence Day', isOptional: false },
    { date: '2026-09-14', name: 'Ganesh Chaturthi', isOptional: false },
    { date: '2026-10-02', name: 'Gandhi Jayanti', isOptional: false },
    { date: '2026-10-20', name: 'Dussehra / Vijayadashami', isOptional: false },
    { date: '2026-11-08', name: 'Diwali / Deepavali', isOptional: false },
    { date: '2026-11-24', name: 'Guru Nanak Jayanti', isOptional: true },
    { date: '2026-12-25', name: 'Christmas Day', isOptional: false },
  ],
  2027: [
    { date: '2027-01-01', name: 'New Year\'s Day', isOptional: true },
    { date: '2027-01-14', name: 'Makar Sankranti / Pongal', isOptional: false },
    { date: '2027-01-26', name: 'Republic Day', isOptional: false },
    { date: '2027-03-10', name: 'Id-ul-Fitr (Ramzan)', isOptional: false },
    { date: '2027-03-22', name: 'Holi', isOptional: false },
    { date: '2027-03-26', name: 'Good Friday', isOptional: false },
    { date: '2027-05-01', name: 'May Day / Labour Day', isOptional: false },
    { date: '2027-08-15', name: 'Independence Day', isOptional: false },
    { date: '2027-10-02', name: 'Gandhi Jayanti', isOptional: false },
    { date: '2027-10-09', name: 'Dussehra / Vijayadashami', isOptional: false },
    { date: '2027-10-29', name: 'Diwali / Deepavali', isOptional: false },
    { date: '2027-12-25', name: 'Christmas Day', isOptional: false },
  ],
};

const pad2 = (n) => String(n).padStart(2, '0');

function toIsoDate(year, month, day) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/** Parses a cell or string into YYYY-MM-DD, supporting Excel dates, ISO, DD/MM/YYYY, "15 Aug 2026", "Aug 15, 2026". */
export function parseDateValue(value, fallbackYear = new Date().getFullYear()) {
  if (value == null || value === '') return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return toIsoDate(value.getUTCFullYear(), value.getUTCMonth() + 1, value.getUTCDate());
  }
  if (typeof value === 'number' && value > 25000 && value < 80000) {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (parsed) return toIsoDate(parsed.y, parsed.m, parsed.d);
  }
  const text = String(value).trim();
  if (!text) return null;

  // YYYY-MM-DD or YYYY/MM/DD
  let m = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) return toIsoDate(Number(m[1]), Number(m[2]), Number(m[3]));

  // DD/MM/YYYY or DD-MM-YYYY (if first part <= 12 and second > 12, treat as MM/DD/YYYY)
  m = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    let y = Number(m[3]);
    if (y < 100) y += 2000;
    if (a <= 12 && b > 12) return toIsoDate(y, a, b);
    return toIsoDate(y, b, a);
  }

  // "15 Aug 2026", "15-August-2026", "15 Aug"
  m = text.match(/^(\d{1,2})(?:st|nd|rd|th)?[\s,-]+([a-zA-Z]{3,9})(?:[\s,-]+(\d{2,4}))?$/);
  if (m) {
    const month = MONTHS[m[2].toLowerCase()];
    if (month) {
      let y = m[3] ? Number(m[3]) : fallbackYear;
      if (y < 100) y += 2000;
      return toIsoDate(y, month, Number(m[1]));
    }
  }

  // "Aug 15, 2026", "August 15 2026", "Aug 15"
  m = text.match(/^([a-zA-Z]{3,9})[\s.-]+(\d{1,2})(?:st|nd|rd|th)?(?:[\s,.-]+(\d{2,4}))?$/);
  if (m) {
    const month = MONTHS[m[1].toLowerCase()];
    if (month) {
      let y = m[3] ? Number(m[3]) : fallbackYear;
      if (y < 100) y += 2000;
      return toIsoDate(y, month, Number(m[2]));
    }
  }

  return null;
}

const WEEKDAY_WORD = /^(mon|monday|tue|tues|tuesday|wed|wednesday|thu|thur|thurs|thursday|fri|friday|sat|saturday|sun|sunday)$/i;
const HEADER_WORD = /^(s\.?\s*no\.?|sr\.?\s*no\.?|#|date|day|holiday|holiday\s*name|name|occasion|festival|type|optional|remarks?)$/i;
const OPTIONAL_WORD = /\b(optional|restricted|floating|rh)\b/i;

function cleanName(raw) {
  return String(raw ?? '')
    .replace(/\s+/g, ' ')
    .replace(/^[-–—:|•\d.)\s]+/, '')
    .replace(/[-–—:|]+$/, '')
    .trim()
    .slice(0, 120);
}

function extractFromRows(rows, fallbackYear) {
  const results = [];
  for (const row of rows) {
    if (!Array.isArray(row) || !row.length) continue;
    let date = null;
    let dateIdx = -1;
    for (let i = 0; i < row.length; i += 1) {
      const parsed = parseDateValue(row[i], fallbackYear);
      if (parsed) {
        date = parsed;
        dateIdx = i;
        break;
      }
    }
    if (!date) continue;

    const rest = row
      .map((cell, idx) => (idx === dateIdx ? '' : String(cell ?? '').trim()))
      .filter((s) => s && !/^\d+$/.test(s) && !WEEKDAY_WORD.test(s) && !HEADER_WORD.test(s));

    const isOptional = rest.some((s) => OPTIONAL_WORD.test(s));
    const nameCell = rest.find((s) => !/^(optional|mandatory|public|national|gazetted|restricted|floating|yes|no|true|false)$/i.test(s));
    const name = cleanName(nameCell);
    if (name) results.push({ date, name, isOptional });
  }
  return results;
}

const INLINE_DATE_PATTERNS = [
  /\b(\d{4}[-/.]\d{1,2}[-/.]\d{1,2})\b/,
  /\b(\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4})\b/,
  /\b(\d{1,2}(?:st|nd|rd|th)?[\s,-]+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*(?:[\s,-]+\d{2,4})?)\b/i,
  /\b((?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*[\s.-]+\d{1,2}(?:st|nd|rd|th)?(?:[\s,.-]+\d{2,4})?)\b/i,
];

function extractFromLines(text, fallbackYear) {
  const results = [];
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    let matchedText = null;
    let date = null;
    for (const pattern of INLINE_DATE_PATTERNS) {
      const m = line.match(pattern);
      if (m) {
        const parsed = parseDateValue(m[1], fallbackYear);
        if (parsed) {
          matchedText = m[0];
          date = parsed;
          break;
        }
      }
    }
    if (!date) continue;
    const remainder = line
      .replace(matchedText, ' ')
      .replace(/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|wed|thu|fri|sat|sun)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const isOptional = OPTIONAL_WORD.test(remainder);
    const name = cleanName(remainder.replace(/\((?:optional|restricted|floating|rh)\)/gi, '').replace(/\b(optional|restricted|floating|public holiday|national holiday|mandatory)\b/gi, ''));
    if (name && !HEADER_WORD.test(name)) results.push({ date, name, isOptional });
  }
  return results;
}

function decodeXmlEntities(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function stripTags(xml) {
  return decodeXmlEntities(xml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
}

function parseOdt(buffer, fallbackYear) {
  const zip = new AdmZip(buffer);
  const entry = zip.getEntry('content.xml');
  if (!entry) throw ApiError.badRequest('Invalid ODT file: missing content.xml');
  const xml = entry.getData().toString('utf8');

  // Prefer table rows if present, otherwise fall back to paragraphs.
  const rowMatches = [...xml.matchAll(/<table:table-row\b[^>]*>([\s\S]*?)<\/table:table-row>/g)];
  if (rowMatches.length) {
    const rows = rowMatches.map((m) =>
      [...m[1].matchAll(/<table:table-cell\b[^>]*>([\s\S]*?)<\/table:table-cell>/g)].map((c) => stripTags(c[1])),
    );
    const fromTable = extractFromRows(rows, fallbackYear);
    if (fromTable.length) return fromTable;
  }
  const paragraphs = [...xml.matchAll(/<text:p\b[^>]*>([\s\S]*?)<\/text:p>/g)].map((m) => stripTags(m[1]));
  return extractFromLines(paragraphs.join('\n'), fallbackYear);
}

function parseDocx(buffer, fallbackYear) {
  const zip = new AdmZip(buffer);
  const entry = zip.getEntry('word/document.xml');
  if (!entry) throw ApiError.badRequest('Invalid DOCX file: missing word/document.xml');
  const xml = entry.getData().toString('utf8');

  const rowMatches = [...xml.matchAll(/<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/g)];
  if (rowMatches.length) {
    const rows = rowMatches.map((m) =>
      [...m[1].matchAll(/<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/g)].map((c) => stripTags(c[1])),
    );
    const fromTable = extractFromRows(rows, fallbackYear);
    if (fromTable.length) return fromTable;
  }
  const paragraphs = [...xml.matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g)].map((m) => stripTags(m[1]));
  return extractFromLines(paragraphs.join('\n'), fallbackYear);
}

function dedupeAndSort(items) {
  const byDate = new Map();
  for (const item of items) {
    if (!item.date || !item.name) continue;
    if (!byDate.has(item.date)) byDate.set(item.date, { date: item.date, name: item.name, isOptional: Boolean(item.isOptional) });
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export async function parseHolidayFile(buffer, originalName, fallbackYear = new Date().getFullYear()) {
  const ext = String(originalName ?? '').toLowerCase().split('.').pop() ?? '';
  let items = [];

  if (['xlsx', 'xls', 'ods', 'csv', 'tsv'].includes(ext)) {
    const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: '' });
      items.push(...extractFromRows(rows, fallbackYear));
    }
  } else if (ext === 'pdf') {
    const { text } = await extractText(new Uint8Array(buffer), { mergePages: true });
    items = extractFromLines(text, fallbackYear);
  } else if (ext === 'odt') {
    items = parseOdt(buffer, fallbackYear);
  } else if (ext === 'docx') {
    items = parseDocx(buffer, fallbackYear);
  } else if (['txt', 'md'].includes(ext)) {
    items = extractFromLines(buffer.toString('utf8'), fallbackYear);
  } else {
    throw ApiError.badRequest('Unsupported file format. Upload .xlsx, .xls, .ods, .csv, .pdf, .odt, .docx, or .txt.');
  }

  return dedupeAndSort(items);
}

let cachedCountries = null;

export async function listPublicHolidayCountries() {
  if (cachedCountries) return cachedCountries;
  try {
    const res = await fetch('https://date.nager.at/api/v3/AvailableCountries', { signal: AbortSignal.timeout(6000) });
    if (res.ok) {
      const list = await res.json();
      if (Array.isArray(list) && list.length) {
        const byCode = new Map(list.map((c) => [c.countryCode, { countryCode: c.countryCode, name: c.name }]));
        if (!byCode.has('IN')) byCode.set('IN', { countryCode: 'IN', name: 'India' });
        cachedCountries = [...byCode.values()].sort((a, b) => a.name.localeCompare(b.name));
        return cachedCountries;
      }
    }
  } catch {
    // Fall back to built-in country list when offline.
  }
  return [...FALLBACK_COUNTRIES].sort((a, b) => a.name.localeCompare(b.name));
}

export async function fetchOnlineHolidays(countryCode, year) {
  const code = String(countryCode ?? '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) throw ApiError.badRequest('Invalid country code');

  if (code === 'IN' && INDIA_HOLIDAYS[year]) {
    return INDIA_HOLIDAYS[year];
  }

  try {
    const res = await fetch(`https://date.nager.at/api/v3/PublicHolidays/${year}/${code}`, { signal: AbortSignal.timeout(8000) });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) {
        return dedupeAndSort(
          data.map((item) => ({
            date: item.date,
            name: String(item.name || item.localName || '').slice(0, 120),
            isOptional: item.global === false,
          })),
        );
      }
    }
    if (res.status === 404 || res.status === 204) return [];
  } catch {
    throw ApiError.badGateway('Could not reach the online holidays source. Try again or upload a file instead.');
  }
  return [];
}

export async function bulkImportHolidays(req, holidays) {
  const organizationId = req.organization.id;
  const unique = dedupeAndSort(holidays);
  if (!unique.length) return { added: 0, skipped: 0 };

  const existing = await OrgHoliday.findAll({
    where: { organizationId, date: { [Op.in]: unique.map((h) => h.date) } },
    attributes: ['date'],
  });
  const taken = new Set(existing.map((row) => row.date));
  const toCreate = unique.filter((h) => !taken.has(h.date));

  if (toCreate.length) {
    await OrgHoliday.bulkCreate(toCreate.map((h) => ({ organizationId, ...h })));
    await logWorkspaceAction({
      organizationId,
      actorId: req.user.id,
      action: 'attendance.holidays_imported',
      targetType: 'organization',
      targetId: organizationId,
      meta: { added: toCreate.length, skipped: unique.length - toCreate.length },
    });
  }

  return { added: toCreate.length, skipped: unique.length - toCreate.length };
}
