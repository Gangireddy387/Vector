export const DEFAULT_PEOPLE_LABEL = 'People'
export const PEOPLE_LABEL_MAX = 24
export const PEOPLE_LABEL_PRESETS = ['People', 'Employees', 'Team members', 'Staff', 'Members', 'Colleagues'] as const

const SINGULAR: Record<string, string> = {
  People: 'Person',
  Employees: 'Employee',
  'Team members': 'Team member',
  Staff: 'Staff member',
  Members: 'Member',
  Colleagues: 'Colleague',
}

/** Organization directory title. Empty or missing values fall back to People. */
export function normalizePeopleLabel(value?: string | null) {
  const label = String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, PEOPLE_LABEL_MAX)
  return label || DEFAULT_PEOPLE_LABEL
}

export function peopleLabelSingular(label: string) {
  const normalized = normalizePeopleLabel(label)
  if (SINGULAR[normalized]) return SINGULAR[normalized]
  if (/ies$/i.test(normalized)) return normalized.replace(/ies$/i, 'y')
  if (/s$/i.test(normalized) && !/ss$/i.test(normalized)) return normalized.slice(0, -1)
  return normalized
}

export function peopleCountLabel(label: string, count: number) {
  return count === 1 ? peopleLabelSingular(label) : normalizePeopleLabel(label)
}
