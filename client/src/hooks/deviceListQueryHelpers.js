const SET_FILTER_TYPES = new Set(['status', 'dropdown', 'select', 'multiselect', 'tags', 'smartPick']);

export const deviceListFiltersSig = (filters) => {
  if (!filters || typeof filters !== 'object') return '';
  const keys = Object.keys(filters).filter((k) => filters[k] != null && filters[k] !== '').sort();
  if (!keys.length) return '';
  const slim = {};
  keys.forEach((k) => {
    slim[k] = filters[k];
  });
  return JSON.stringify(slim);
};

export const deviceFacetKeysFromColumns = (columns) =>
  (Array.isArray(columns) ? columns : [])
    .filter((col) => col?.key && (col.filterAsList || SET_FILTER_TYPES.has(String(col.dataType || ''))))
    .map((col) => String(col.key));

export const unwrapDeviceList = (payload, mapRows, page, limit) => {
  const data = payload && typeof payload === 'object' ? payload : {};
  const rawRows = Array.isArray(payload) ? payload : data.rows;
  const rows = mapRows(rawRows);
  return {
    rows,
    total: Number(data.total) || rows.length,
    page: Number(data.page) || page,
    limit: Number(data.limit) || limit,
  };
};
