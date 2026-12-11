import { successResponse } from '../../../core/response.js';
import * as service from './communication-template.service.js';

const handle = (fn, status = 200) => async (req, res, next) => {
  try {
    return successResponse(res, await fn(req), status);
  } catch (error) {
    next(error);
  }
};

export const list = handle((req) => service.listTemplates({ archived: req.query.archived, search: req.query.search }));
export const get = handle((req) => service.getTemplate(req.params.id));
export const create = handle((req) => service.createTemplate(req.body, req.user?.id), 201);
export const update = handle((req) => service.updateTemplate(req.params.id, req.body, req.user?.id));
export const setArchived = handle((req) =>
  service.setTemplateArchived(req.params.id, req.body?.archived === true, req.user?.id),
);
export const remove = handle((req) => service.deleteTemplate(req.params.id));
