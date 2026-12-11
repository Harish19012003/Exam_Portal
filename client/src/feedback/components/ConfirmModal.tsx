import { useMemo, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { isCustomConfirm } from '../confirmPresets';
import { ICON_VARIANT_TOKENS, modalActionButtonClass } from '../feedbackTokens';
import type { ConfirmItem } from '../types';

interface ConfirmModalProps {
  confirm: ConfirmItem;
  isDarkMode: boolean;
  onDismiss: () => void;
}

// Confirm dialogs follow the portal theme (CSS variables from index.css) so they match the other modals in light and dark.
const FOCUS = 'outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary-color,#5c43fa)]/40 focus-visible:ring-offset-1';
const BUTTON = `min-h-[44px] flex-1 rounded-[10px] px-4 py-2.5 text-[13px] font-semibold transition-colors ${FOCUS}`;
const CANCEL_BUTTON = `${BUTTON} border border-[var(--border-color,#e6e8eb)] bg-[var(--bg-card,#ffffff)] text-[var(--text-primary,#1e2022)] hover:bg-[var(--primary-light,#f0edff)]`;
const PRIMARY_BUTTON = `${BUTTON} bg-[var(--primary-color,#5c43fa)] text-white hover:bg-[var(--primary-hover,#4e39d4)] disabled:opacity-45 disabled:pointer-events-none`;
const DANGER_BUTTON = `${BUTTON} bg-red-600 text-white hover:bg-red-700 focus-visible:ring-red-500/40 disabled:opacity-45 disabled:pointer-events-none`;
const INPUT =
  `mt-1.5 w-full min-h-[44px] rounded-[10px] border border-[var(--border-color,#e6e8eb)] bg-[var(--bg-card,#ffffff)] px-3 py-2 text-[13px] text-[var(--text-primary,#1e2022)] placeholder:text-[var(--text-secondary,#747980)] ${FOCUS}`;

export function ConfirmModal({ confirm, isDarkMode, onDismiss }: ConfirmModalProps) {
  const styles = ICON_VARIANT_TOKENS[confirm.variant];
  const isDelete = confirm.name === 'confirm.delete';
  const Icon = isDelete ? Trash2 : styles.icon;
  const isCustom = isCustomConfirm(confirm.name);
  const customActions = confirm.actions?.length ? confirm.actions : null;
  const challenge = String(confirm.confirmText || '').trim();
  const [typed, setTyped] = useState('');
  const challengeOk = useMemo(() => {
    if (!challenge) return true;
    return typed.trim() === challenge;
  }, [challenge, typed]);
  const challengeLabel =
    confirm.confirmTextLabel?.trim() ||
    (challenge ? `Type ${challenge} to confirm` : '');

  const handleCancel = () => {
    confirm.onCancel?.();
    onDismiss();
  };

  const handleConfirm = () => {
    if (!challengeOk) return;
    confirm.onConfirm?.();
    onDismiss();
  };

  const confirmBtnClass = confirm.confirmVariant === 'destructive' ? DANGER_BUTTON : PRIMARY_BUTTON;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={`confirm-title-${confirm.id}`}
      className="w-full max-h-[min(90vh,90dvh)] flex flex-col overflow-hidden rounded-[14px] border border-[var(--border-color,#e6e8eb)] bg-[var(--bg-card,#ffffff)] text-[var(--text-primary,#1e2022)] shadow-[0_24px_60px_rgba(3, 7, 18,0.35)] animate-[slideUp_0.2s_ease-out]"
      onClick={e => e.stopPropagation()}
    >
      <div className="flex items-start gap-3.5 px-5 pt-5 pb-3 flex-shrink-0">
        <div
          className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl
            ${isDelete ? 'bg-red-500/10' : confirm.variant === 'info' ? 'bg-[var(--primary-light,#f0edff)]' : styles.iconBg}`}
        >
          <Icon
            className={`h-5 w-5 ${isDelete ? 'text-red-600' : confirm.variant === 'info' ? 'text-[var(--primary-color,#5c43fa)]' : styles.iconColor}`}
            strokeWidth={2.25}
          />
        </div>

        <div className="min-w-0 flex-1 pt-0.5">
          {confirm.title && (
            <p id={`confirm-title-${confirm.id}`} className="text-[15px] font-semibold leading-snug">
              {confirm.title}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={handleCancel}
          className={`-mr-1 -mt-1 flex min-h-[44px] min-w-[44px] sm:h-8 sm:w-8 sm:min-h-0 sm:min-w-0 flex-shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary,#747980)] transition-colors hover:bg-[var(--primary-light,#f0edff)] hover:text-[var(--text-primary,#1e2022)] ${FOCUS}`}
          aria-label="Close"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-3">
        {confirm.message && (
          <p className="text-[13px] leading-relaxed text-[var(--text-secondary,#747980)] break-words">
            {confirm.message}
          </p>
        )}
        {(confirm.tertiary ?? confirm.description) && (
          <p className="mt-2 text-[12px] leading-snug text-[var(--text-secondary,#747980)] opacity-80">
            {confirm.tertiary ?? confirm.description}
          </p>
        )}
        {challenge ? (
          <div className="mt-3">
            <label
              htmlFor={`confirm-text-${confirm.id}`}
              className="block text-[12px] font-medium text-[var(--text-primary,#1e2022)]"
            >
              {challengeLabel}
            </label>
            <input
              id={`confirm-text-${confirm.id}`}
              type="text"
              autoFocus
              autoComplete="off"
              spellCheck={false}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && challengeOk) {
                  e.preventDefault();
                  handleConfirm();
                }
              }}
              placeholder={challenge}
              className={INPUT}
              aria-required="true"
            />
          </div>
        ) : null}
      </div>

      <div
        className={`flex-shrink-0 px-5 py-4 border-t border-[var(--border-color,#e6e8eb)] flex gap-2 ${
          isCustom && customActions ? 'flex-wrap justify-end' : 'gap-3'
        }`}
      >
        {isCustom && customActions ? (
          customActions.map((action, i) => (
            <button
              key={i}
              type="button"
              onClick={() => {
                action.onClick?.();
                onDismiss();
              }}
              className={modalActionButtonClass(action, isDarkMode)}
            >
              {action.label}
            </button>
          ))
        ) : (
          <>
            <button
              type="button"
              autoFocus={!challenge}
              onClick={handleCancel}
              className={CANCEL_BUTTON}
            >
              {confirm.cancelLabel ?? 'Cancel'}
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={!challengeOk}
              className={confirmBtnClass}
            >
              {confirm.confirmLabel ?? 'Confirm'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
