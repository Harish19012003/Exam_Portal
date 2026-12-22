import { canAction } from '@exam-view/shared';
import { assigneeFieldKeys, getAccessFor, rowVisible, stripHidden } from '../../../core/access.js';
import { logger } from '../../../core/logger.js';
import {
  emitExamTableEvent,
  emitServerEvent,
  fetchLocalExamRoomSockets,
  onServerEvent,
  setExamRoomAuthorizer,
} from '../../../core/socket.js';
import * as examService from '../exams/exam.service.js';

const ROW_SAVED = 'exam-table:row-saved';

/** Minimal req-shaped object so access helpers can run outside an HTTP request. */
const accessReq = async (userId, examId) => {
  const { access, me } = await getAccessFor(userId);
  return { access, me, user: { id: userId }, params: { examId: String(examId) } };
};

const canSeeExam = async (req) => {
  if (!canAction(req.access, 'exams', 'view')) return false;
  const exam = await examService.getExamForAccess(req.params.examId);
  return rowVisible(req, 'exams', { ...(exam.values || {}), __id: exam.id });
};

setExamRoomAuthorizer(async (userId, examId) => {
  const req = await accessReq(userId, examId);
  if (!(await canSeeExam(req))) return null;
  const me = req.me || {};
  return {
    id: String(me.id || userId),
    name: String(me.name || '').trim() || me.email || 'User',
    email: me.email || '',
    role: '',
    avatarUrl: me.avatarUrl || '',
  };
});

/**
 * Sends a saved row to this process's viewers with each user's column / row rules applied.
 * Viewers who may no longer see the row get it removed instead.
 */
const deliverRowSaved = async ({ examId, view, tableId, row, fields, actorId }) => {
  const sockets = await fetchLocalExamRoomSockets(examId);
  if (!sockets.length) return;
  const byUser = new Map();
  sockets.forEach((s) => {
    const uid = s.data?.userId;
    if (!uid) return;
    if (!byUser.has(uid)) byUser.set(uid, []);
    byUser.get(uid).push(s);
  });

  const ts = Date.now();
  const ruleValues = { ...(row.values || {}), __id: row.id, __exam_id: String(examId) };
  await Promise.all(
    [...byUser.entries()].map(async ([uid, userSockets]) => {
      const req = await accessReq(uid, examId);
      if (!canAction(req.access, tableId, 'view')) return;
      const payload = rowVisible(req, tableId, ruleValues, fields)
        ? {
            kind: 'row:updated',
            view,
            rowId: String(row.id),
            values: stripHidden(req, tableId, row.values || {}),
            updatedAt: row.updatedAt,
            actorId,
          }
        : { kind: 'rows:deleted', view, ids: [String(row.id)], all: false, actorId };
      userSockets.forEach((s) => s.emit('exam-table:update', { ...payload, examId: String(examId), ts }));
    }),
  );
};

onServerEvent(ROW_SAVED, (msg) => {
  deliverRowSaved(msg).catch((err) => {
    logger.warn('[socket] row delivery failed; sending refetch signal', {
      examId: msg?.examId,
      errMessage: err?.message,
    });
    emitExamTableEvent(msg?.examId, { kind: 'rows:changed', view: msg?.view, actorId: msg?.actorId });
  });
});

/** Fans a saved row out to every server process; each one filters for its own sockets. */
export const broadcastRowUpdated = ({ examId, view, tableId, row, fields, actorId }) => {
  if (!row?.id) return;
  // Only assignee columns affect row visibility, so keep the cross-process message small.
  const assigneeKeys = new Set(assigneeFieldKeys(fields || []));
  emitServerEvent(ROW_SAVED, {
    examId: String(examId),
    view,
    tableId,
    row: { id: row.id, values: row.values || {}, updatedAt: row.updatedAt },
    fields: (fields || []).filter((f) => assigneeKeys.has(f?.key)),
    actorId,
  });
};
