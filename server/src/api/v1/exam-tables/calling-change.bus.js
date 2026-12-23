/**
 * In-process signal fired after any write to `exam_calling_rows` (Op/Guard Calling + AI Calling).
 * Lets other modules (e.g. the AI Calling → other-portal push) react without importing
 * the calling repository into their own write path.
 */
import { EventEmitter } from 'node:events';

const bus = new EventEmitter();
bus.setMaxListeners(20);

const EVENT = 'calling:changed';

export const notifyCallingChanged = (examId) => {
  const id = String(examId || '').trim();
  if (id) bus.emit(EVENT, id);
};

/** Returns an unsubscribe function. */
export const onCallingChanged = (handler) => {
  bus.on(EVENT, handler);
  return () => bus.off(EVENT, handler);
};
