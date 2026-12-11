/** Bulk dropdown list import/export parsers (extracted from ConfigTab.jsx). */

export const parseBulkOptionsText = (
  rawText,
  { splitCommas = false, removeDuplicates = true } = {},
) => {
  if (!rawText || typeof rawText !== 'string') return [];

  const lines = rawText.split(/\r?\n/);
  const items = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (splitCommas) {
      const parts = trimmed.split(',').map((p) => p.trim()).filter(Boolean);
      items.push(...parts);
    } else {
      items.push(trimmed);
    }
  }

  const cleaned = items
    .map((item) =>
      item
        .replace(/^\[[ xX]?\]\s*/, '')
        .replace(/^(\d+[\.\)]|[-*•])\s*/, '')
        .trim(),
    )
    .filter((item) => item.length > 0);

  if (!removeDuplicates) return cleaned;

  const seen = new Set();
  const unique = [];
  for (const item of cleaned) {
    const lower = item.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      unique.push(item);
    }
  }
  return unique;
};

export const detectListNameFromText = (rawText) => {
  if (!rawText || typeof rawText !== 'string') return null;
  const firstLine = rawText.trim().split(/\r?\n/)[0]?.trim() || '';
  const colonMatch = firstLine.match(/^#?\s*([A-Za-z0-9 _-]+):\s*$/);
  if (colonMatch) return colonMatch[1].trim();
  const hashMatch = firstLine.match(/^#+\s*([A-Za-z0-9 _-]+)$/);
  if (hashMatch) return hashMatch[1].trim();
  const listColonMatch = firstLine.match(/^(?:list|name):\s*([A-Za-z0-9 _-]+)$/i);
  if (listColonMatch) return listColonMatch[1].trim();
  return null;
};

export const normalizeBulkOption = (o) => {
  if (typeof o === 'string') {
    const label = o.trim();
    return label ? { label } : null;
  }
  if (!o || typeof o !== 'object') return null;
  const label = String(o.label ?? o.name ?? o.value ?? '').trim();
  if (!label) return null;
  const id = typeof o.id === 'string' && o.id.trim() ? o.id.trim() : undefined;
  return id ? { id, label } : { label };
};

const mapBulkListItem = (item) => {
  if (!item || !(item.name || item.title)) return null;
  const name = String(item.name || item.title).trim();
  if (!name) return null;

  let options = [];
  if (Array.isArray(item.options)) {
    options = item.options.map(normalizeBulkOption).filter(Boolean);
  } else if (typeof item.options === 'string') {
    options = parseBulkOptionsText(item.options, { splitCommas: true })
      .map((label) => ({ label }))
      .filter((o) => o.label);
  }

  if (options.length === 0) return null;
  return { name, options };
};

export const parseMultipleBulkLists = (text) => {
  if (!text || typeof text !== 'string') return [];

  const trimmed = text.trim();
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const items = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.lists)
          ? parsed.lists
          : parsed?.name || parsed?.title
            ? [parsed]
            : [];
      return items.map(mapBulkListItem).filter(Boolean);
    } catch {
      // not JSON, fallback to line parser
    }
  }

  const lines = text.split(/\r?\n/);
  const lists = [];
  let currentList = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const headerMatch =
      line.match(/^#?\s*([A-Za-z0-9 _-]+):\s*$/) ||
      line.match(/^#+\s*([A-Za-z0-9 _-]+)$/) ||
      line.match(/^(?:list|name):\s*([A-Za-z0-9 _-]+)$/i);

    if (headerMatch) {
      if (currentList && currentList.options.length > 0) lists.push(currentList);
      currentList = { name: headerMatch[1].trim(), options: [] };
      continue;
    }

    if (!currentList) currentList = { name: 'Untitled list', options: [] };

    const cleanedOption = line
      .replace(/^\[[ xX]?\]\s*/, '')
      .replace(/^(\d+[\.\)]|[-*•])\s*/, '')
      .trim();

    if (cleanedOption) currentList.options.push({ label: cleanedOption });
  }

  if (currentList && currentList.options.length > 0) lists.push(currentList);
  return lists;
};

export const buildDropdownListsExportPayload = (lists) =>
  (Array.isArray(lists) ? lists : [])
    .map((list) => {
      if (!list?.name) return null;
      const options = (list.options || [])
        .map((o) => normalizeBulkOption(typeof o === 'string' ? o : { id: o?.id, label: o?.label }))
        .filter(Boolean);
      if (options.length === 0) return null;
      return { name: String(list.name).trim(), options };
    })
    .filter(Boolean);