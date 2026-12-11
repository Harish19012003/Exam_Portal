import { successResponse } from '../../../core/response.js';
import * as locationService from './location.service.js';
import * as fieldsService from './location-fields.service.js';
import { createFlatTableAccess } from '../shared/flat-table-access.js';

const handle = (fn, status = 200) => async (req, res, next) => {
  try {
    return successResponse(res, await fn(req), status);
  } catch (error) {
    next(error);
  }
};

const guarded = createFlatTableAccess('locations', {
  list: () => locationService.getAllLocations(),
  get: (id) => locationService.getLocationById(id),
  create: (values) => locationService.createLocation(values),
  update: (id, values, version) => locationService.updateLocation(id, values, version),
  remove: (ids) => locationService.deleteLocations(ids),
  removeAll: () => locationService.deleteAllLocations(),
  import: (rows) => locationService.importLocations(rows),
  config: () => fieldsService.getConfig(),
  saveConfig: (body, userId) => fieldsService.saveConfig(body, userId),
});

export const listLocations = handle(guarded.list);
export const getLocation = handle(guarded.get);
export const createLocation = handle(guarded.create, 201);
export const updateLocation = handle(guarded.update);
export const deleteLocations = handle(guarded.remove);
export const importLocations = handle(guarded.import, 201);
export const getConfig = handle(guarded.config);
export const saveConfig = handle(guarded.saveConfig);
