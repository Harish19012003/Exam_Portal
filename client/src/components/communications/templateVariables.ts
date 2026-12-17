/**
 * Template variables
 *
 * `{{name}}` tags usable in a template's subject / body / WhatsApp text.
 *   - built-in tags come from this catalog (each with a sample value for Preview)
 *   - custom tags belong to one template and carry a fixed value (text, link or image URL)
 */

export interface TemplateVariable { name: string; sample: string; hint: string }
export interface CustomTag { id: string; name: string; value: string }

export const BUILT_IN_VARIABLES: TemplateVariable[] = [
  { name: 'first_name', sample: 'Priya', hint: "Recipient's first name" },
  { name: 'last_name', sample: 'Sharma', hint: "Recipient's last name" },
  { name: 'full_name', sample: 'Priya Sharma', hint: "Recipient's full name" },
  { name: 'email', sample: 'priya@example.com', hint: "Recipient's email address" },
  { name: 'portal_name', sample: 'Exam View', hint: 'Portal name (Platform Settings)' },
  { name: 'login_url', sample: 'https://examview.portal.com/login', hint: 'Sign-in link' },
  { name: 'exam_name', sample: 'SSC CGL 2026 — Tier 1', hint: 'Exam name' },
  { name: 'exam_date', sample: '14 Dec 2026', hint: 'Exam date' },
  { name: 'exam_city', sample: 'Pune', hint: 'Exam city' },
  { name: 'support_email', sample: 'support@examview.portal.com', hint: 'Support email address' },
]

const BUILT_IN_NAMES = new Set(BUILT_IN_VARIABLES.map((v) => v.name))

const TAG_RE = /\{\{\s*([A-Za-z][A-Za-z0-9_]*)\s*\}\}/g

export const TAG_NAME_RE = /^[a-z][a-z0-9_]*$/

/** Returns an error message, or null when `name` is usable as a new custom tag. */
export function validateCustomTagName(name: string, existing: CustomTag[]): string | null {
  if (!name) return 'Give the tag a name.'
  if (!TAG_NAME_RE.test(name)) return 'Use lowercase letters, numbers and underscores (start with a letter).'
  if (BUILT_IN_NAMES.has(name)) return `"${name}" is already a built-in tag.`
  if (existing.some((t) => t.name === name)) return `"${name}" already exists in this template.`
  return null
}

/** Custom link values must be http(s); anything else is treated as plain text. */
export function validateCustomTagValue(value: string): string | null {
  if (!value.trim()) return 'Give the tag a value.'
  if (/^[a-z][a-z0-9+.-]*:/i.test(value.trim()) && !/^https?:\/\//i.test(value.trim())) {
    return 'Links must start with http:// or https://.'
  }
  return null
}

/** Names used in `texts` that are neither built-in, a custom tag of this template, nor an extra tag from the host. */
export function findUnknownTags(texts: string[], custom: CustomTag[], extra: TemplateVariable[] = []): string[] {
  const known = new Set([...BUILT_IN_NAMES, ...custom.map((t) => t.name), ...extra.map((v) => v.name)])
  const unknown = new Set<string>()
  for (const text of texts) {
    for (const m of text.matchAll(TAG_RE)) if (!known.has(m[1])) unknown.add(m[1])
  }
  return [...unknown]
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Replace known tags with their value (custom first, then built-in sample); unknown tags stay as typed. */
export function resolveTags(text: string, custom: CustomTag[], asHtml: boolean, extra: TemplateVariable[] = []): string {
  return text.replace(TAG_RE, (whole, name: string) => {
    const value = custom.find((t) => t.name === name)?.value
      ?? BUILT_IN_VARIABLES.find((v) => v.name === name)?.sample
      ?? extra.find((v) => v.name === name)?.sample
    if (value === undefined) return whole
    return asHtml ? escapeHtml(value) : value
  })
}

/** Distinct `{{tag}}` names used in `text` — drives the "dynamic variables active" counter. */
export function countUsedTags(text: string): number {
  return new Set([...text.matchAll(TAG_RE)].map((m) => m[1])).size
}

/** Visible characters of an HTML body (tags stripped, entities decoded to one char each). */
export function plainTextLength(html: string): number {
  return html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&[a-z#0-9]+;/gi, '_').length
}
