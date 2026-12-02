/**
 * Iconify setup — stop the CDN request storm.
 *
 * Default @iconify/react fetches every unknown icon from api.iconify.design
 * (and backup hosts). Table cells / remounts then spam thousands of requests.
 *
 * We:
 * 1. Register UI icons offline from @iconify-json packages (zero network).
 * 2. Point the API at a single host (no multi-host failover spam).
 * 3. Expose ensureIcons() that loads each name at most once (no retry loops).
 */
import { addAPIProvider, addCollection, iconLoaded, loadIcons } from '@iconify/react';
import { getIcons } from '@iconify/utils';
import hugeicons from '@iconify-json/hugeicons/icons.json';
import mdi from '@iconify-json/mdi/icons.json';
import materialSymbols from '@iconify-json/material-symbols/icons.json';

const HUGEICONS = [
  'call',
  'code',
  'copy-01',
  'delete-02',
  'file-01',
  'file-02',
  'file-attachment',
  'file-download',
  'file-upload',
  'flow-connection',
  'folder-open',
  'image-01',
  'link-01',
  'link-square-02',
  'mail-01',
  'printer',
  'search-01',
  'share-01',
  'sidebar-right',
  'star',
  'upload-01',
];

const MDI = ['whatsapp'];
const MATERIAL = ['construction'];

const registerSubset = (collection, names) => {
  const subset = getIcons(collection, names);
  if (subset) addCollection(subset);
};

registerSubset(hugeicons, HUGEICONS);
registerSubset(mdi, MDI);
registerSubset(materialSymbols, MATERIAL);

// One host only — default Iconify also tries api.simplesvg.com / api.unisvg.com on timeout.
addAPIProvider('', {
  resources: ['https://api.iconify.design'],
  rotate: 10000,
  timeout: 4000,
});

/** Names we already asked the API for (success or fail) — never request again. */
const requested = new Set();
let flushTimer = null;
const pending = new Set();

const flushPending = () => {
  flushTimer = null;
  const batch = [...pending].filter((name) => {
    if (!name || iconLoaded(name) || requested.has(name)) return false;
    requested.add(name);
    return true;
  });
  pending.clear();
  if (!batch.length) return;
  loadIcons(batch, (loaded, missing) => {
    (missing || []).forEach((name) => requested.add(String(name)));
    void loaded;
  });
};

/**
 * Batch-load Iconify names that are not in the offline pack (e.g. cell / picker icons).
 * Each name is requested at most once for the lifetime of the page.
 */
export const ensureIcons = (names = []) => {
  let queued = false;
  (Array.isArray(names) ? names : [names]).forEach((raw) => {
    const name = String(raw || '').trim();
    if (!name || !name.includes(':')) return;
    if (iconLoaded(name) || requested.has(name) || pending.has(name)) return;
    pending.add(name);
    queued = true;
  });
  if (!queued) return;
  if (flushTimer != null) return;
  flushTimer = window.setTimeout(flushPending, 32);
};

export const isIconReady = (name) => Boolean(name && iconLoaded(String(name)));
