/**
 * Server-side hygiene for the email body a template stores.
 *
 * The composer already strips scripting in the browser, but that is not a security boundary — anything
 * posted to the API is cleaned again here before it is saved or ever sent. A complete email document
 * (`<html>` / `<style>` / dark-mode rules) is kept as written; only active content is removed.
 */

const BLOCK_PAIRED = /<\s*(script|iframe|object|embed|applet|frameset)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;
const BLOCK_SINGLE = /<\s*\/?\s*(script|iframe|object|embed|applet|frameset|base|meta\s+http-equiv)\b[^>]*>/gi;
/** on…="…" / on…='…' / on…=value */
const EVENT_ATTR = /\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi;
/** href / src / action / formaction / xlink:href pointing at javascript: or script-bearing data: URLs. */
const DANGEROUS_URL = /(\s(?:href|src|action|formaction|xlink:href)\s*=\s*)(["']?)\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^"'>\s]*\2/gi;

export const sanitizeEmailHtml = (html) => {
  if (typeof html !== 'string' || !html) {return '';}
  let out = html;
  // Run twice: removing one construct can expose another that was split around it (e.g. <scr<script>ipt>).
  for (let i = 0; i < 2; i += 1) {
    out = out
      .replace(BLOCK_PAIRED, '')
      .replace(BLOCK_SINGLE, '')
      .replace(EVENT_ATTR, '')
      .replace(DANGEROUS_URL, '$1$2#$2');
  }
  return out;
};
