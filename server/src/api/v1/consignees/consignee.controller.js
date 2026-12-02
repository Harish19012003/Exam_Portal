import { successResponse } from '../../../core/response.js';
import * as consigneeService from './consignee.service.js';
import * as fieldsService from './consignee-fields.service.js';
import { createFlatTableAccess } from '../shared/flat-table-access.js';

const handle = (fn, status = 200) => async (req, res, next) => {
  try {
    return successResponse(res, await fn(req), status);
  } catch (error) {
    next(error);
  }
};

const guarded = createFlatTableAccess('consignees', {
  list: () => consigneeService.getAllConsignees(),
  get: (id) => consigneeService.getConsigneeById(id),
  create: (values) => consigneeService.createConsignee(values),
  update: (id, values, version) => consigneeService.updateConsignee(id, values, version),
  remove: (ids) => consigneeService.deleteConsignees(ids),
  removeAll: () => consigneeService.deleteAllConsignees(),
  import: (rows) => consigneeService.importConsignees(rows),
  config: () => fieldsService.getConfig(),
  saveConfig: (body, userId) => fieldsService.saveConfig(body, userId),
});

export const listConsignees = handle(guarded.list);
export const getConsignee = handle(guarded.get);
export const createConsignee = handle(guarded.create, 201);
export const updateConsignee = handle(guarded.update);
export const deleteConsignees = handle(guarded.remove);
export const importConsignees = handle(guarded.import, 201);
export const getConfig = handle(guarded.config);
export const saveConfig = handle(guarded.saveConfig);
