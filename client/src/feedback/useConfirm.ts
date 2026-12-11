import { useCallback, useMemo, useRef } from 'react';
import { useFeedback } from './feedbackContext';

export interface ConfirmOptions {
  title?: string;
  message: string;
  /** Smaller second line, e.g. what is NOT affected or that it cannot be undone. */
  tertiary?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Red delete-style dialog and button. Use for anything that removes data or lowers security. */
  destructive?: boolean;
  /** Require typing this exact string before Confirm/Delete is enabled (e.g. `DELETE`). */
  confirmText?: string;
  /** Override input hint. Defaults to “Type {confirmText} to confirm”. */
  confirmTextLabel?: string;
}

export type ConfirmFn = ((options: ConfirmOptions) => Promise<boolean>) & {
  /** Close any open confirm without accepting (e.g. route/tab changed). */
  cancel: () => void;
};

/**
 * Promise-based replacement for window.confirm, shown with the app's own confirm dialog.
 *
 *   const confirm = useConfirm();
 *   if (!(await confirm({ title: 'Delete group?', message: '…', destructive: true }))) return;
 *   confirm.cancel(); // dismiss without confirming
 *
 * Resolves true on confirm; false on Cancel, the X, Escape, a click outside, or when a newer prompt replaces it.
 */
export function useConfirm(): ConfirmFn {
  const { show, dismissConfirm } = useFeedback();
  const pending = useRef<((ok: boolean) => void) | null>(null);

  const cancel = useCallback(() => {
    pending.current?.(false);
    pending.current = null;
    dismissConfirm();
  }, [dismissConfirm]);

  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>(resolve => {
        pending.current?.(false);
        pending.current = resolve;
        const done = (ok: boolean) => {
          if (pending.current === resolve) pending.current = null;
          resolve(ok);
        };
        show(options.destructive ? 'confirm.delete' : 'confirm.default', {
          title: options.title ?? (options.destructive ? 'Are you sure?' : 'Confirm action'),
          message: options.message,
          // The presets carry generic second lines ("can be reversed later"); only show what the caller says is true.
          tertiary: options.tertiary ?? (options.destructive ? 'This action cannot be undone.' : ''),
          confirmLabel: options.confirmLabel ?? (options.destructive ? 'Delete' : 'Confirm'),
          cancelLabel: options.cancelLabel ?? 'Cancel',
          confirmText: options.confirmText,
          confirmTextLabel: options.confirmTextLabel,
          onConfirm: () => done(true),
          onCancel: () => done(false),
        });
      }),
    [show],
  );

  return useMemo(() => Object.assign(confirm, { cancel }), [confirm, cancel]);
}
