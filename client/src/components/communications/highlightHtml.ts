/**
 * HTML / CSS syntax highlighter (display only)
 *
 * Turns source text into escaped HTML with coloured <span>s for the HtmlCodeEditor's backdrop layer.
 * Every character of the input is escaped before it is wrapped, so the output is safe to inject.
 * Colours are the `.hl-*` classes in index.css.
 */

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const span = (cls: string, text: string) => (text ? `<span class="${cls}">${esc(text)}</span>` : '')

// ─── CSS (inside <style>) ───────────────────────────────────────────────────────

const CSS_VALUE_RE = /(\/\*[\s\S]*?\*\/)|("[^"]*"|'[^']*')|(#[0-9a-fA-F]{3,8}\b)|(-?\d*\.?\d+(?:px|%|em|rem|pt|vh|vw|s|ms|deg)?\b)|(!important)|(\{\{[^}]*\}\})/g

function highlightCssValue(value: string): string {
  let out = ''
  let last = 0
  for (const m of value.matchAll(CSS_VALUE_RE)) {
    const start = m.index ?? 0
    out += esc(value.slice(last, start))
    if (m[1]) out += span('hl-comment', m[1])
    else if (m[2]) out += span('hl-value', m[2])
    else if (m[3] || m[4]) out += span('hl-num', m[3] ?? m[4])
    else if (m[5]) out += span('hl-at', m[5])
    else if (m[6]) out += span('hl-variable', m[6])
    last = start + m[0].length
  }
  return out + esc(value.slice(last))
}

const CSS_TOKEN_RE = /(\/\*[\s\S]*?\*\/)|([{};])|([^{};]+)/g

export function highlightCss(css: string): string {
  let out = ''
  for (const m of css.matchAll(CSS_TOKEN_RE)) {
    if (m[1]) { out += span('hl-comment', m[1]); continue }
    if (m[2]) { out += span('hl-punct', m[2]); continue }
    const text = m[3]
    const end = (m.index ?? 0) + m[0].length
    const isRule = css[end] === '{' // text directly before `{` is a selector or an at-rule
    if (isRule) {
      out += /^\s*@/.test(text) ? span('hl-at', text) : span('hl-sel', text)
    } else {
      const colon = text.indexOf(':')
      out += colon === -1
        ? esc(text)
        : esc(text.slice(0, text.length - text.trimStart().length)) // keep leading whitespace
          + span('hl-prop', text.slice(0, colon).trim()) + span('hl-punct', ':') + highlightCssValue(text.slice(colon + 1))
    }
  }
  return out
}

// ─── HTML ───────────────────────────────────────────────────────────────────────

const ATTR_RE = /([^\s=/"'<>]+)(\s*=\s*)?("[^"]*"|'[^']*'|[^\s"'>]+)?/g

/** Attribute value, with `{{variables}}` picked out inside it. */
function highlightValue(value: string): string {
  return value
    .split(/(\{\{[^}]*\}\})/g)
    .map((part) => (/^\{\{[^}]*\}\}$/.test(part) ? span('hl-variable', part) : span('hl-value', part)))
    .join('')
}

function highlightAttributes(raw: string): string {
  let out = ''
  let last = 0
  for (const m of raw.matchAll(ATTR_RE)) {
    const start = m.index ?? 0
    out += esc(raw.slice(last, start))
    out += span('hl-attr', m[1])
    if (m[2]) out += span('hl-eq', m[2])
    if (m[3]) out += highlightValue(m[3])
    last = start + m[0].length
  }
  return out + esc(raw.slice(last))
}

const openTag = (lt: string, name: string, attrs: string, close: string) =>
  span('hl-punct', lt) + span('hl-tag', name) + highlightAttributes(attrs) + span('hl-punct', close)

const TOKEN_RE = new RegExp(
  [
    /(<!--[\s\S]*?-->)/.source,                                              // 1 comment
    /(<![A-Za-z][^>]*>)/.source,                                             // 2 doctype
    /(<style\b)((?:"[^"]*"|'[^']*'|[^>"'])*)(>)([\s\S]*?)(<\/)(style)(>)/.source, // 3–9 <style> block
    /(<\/?)([A-Za-z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)(\/?>)/.source,    // 10–13 tag
    /(\{\{[^}]*\}\})/.source,                                                // 14 variable
    /(&[A-Za-z#0-9]+;)/.source,                                              // 15 entity
  ].join('|'),
  'gi',
)

/** Above this size highlighting is skipped — a plain editor beats a laggy one. */
export const HIGHLIGHT_LIMIT = 200_000

export function highlightHtml(code: string): string {
  if (code.length > HIGHLIGHT_LIMIT) return esc(code)
  let out = ''
  let last = 0
  for (const m of code.matchAll(TOKEN_RE)) {
    const start = m.index ?? 0
    out += esc(code.slice(last, start))
    if (m[1]) out += span('hl-comment', m[1])
    else if (m[2]) out += span('hl-comment', m[2])
    else if (m[3]) {
      out += openTag('<', 'style', m[4], m[5]) + highlightCss(m[6]) + span('hl-punct', m[7]) + span('hl-tag', m[8]) + span('hl-punct', m[9])
    } else if (m[11]) out += openTag(m[10], m[11], m[12], m[13])
    else if (m[14]) out += span('hl-variable', m[14])
    else if (m[15]) out += span('hl-entity', m[15])
    last = start + m[0].length
  }
  return out + esc(code.slice(last))
}
