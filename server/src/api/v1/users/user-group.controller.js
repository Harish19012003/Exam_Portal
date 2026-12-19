import { successResponse } from '../../../core/response.js';
import { generationEtag, sendConditionalJson } from '../../../core/conditional-get.js';
import * as groupService from './user-group.service.js';

const handle = (fn, status = 200) => async (req, res, next) => {
  try {
    return successResponse(res, await fn(req), status);
  } catch (error) {
    next(error);
  }
};

export const listGroups = async (req, res, next) => {
  try {
    const gen = await groupService.getUserGroupsGeneration();
    return await sendConditionalJson(req, res, {
      etag: generationEtag('user-groups', gen),
      load: () => groupService.listGroups(),
      send: successResponse,
    });
  } catch (error) {
    next(error);
  }
};
export const createGroup = handle((req) => groupService.createGroup(req.body, req.user), 201);
export const updateGroup = handle((req) => groupService.updateGroup(req.params.id, req.body));
export const deleteGroup = handle((req) => groupService.deleteGroup(req.params.id));
