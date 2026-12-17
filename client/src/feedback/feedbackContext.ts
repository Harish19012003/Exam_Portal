/**
 * Stable React context for feedback. Kept in its own module so Vite HMR of
 * FeedbackProvider / ConfirmModal does not recreate the context identity and
 * break `useFeedback` / `useConfirm` under the still-mounted provider.
 */
import { createContext, useContext } from 'react';
import type { FeedbackContextValue } from './types';

export const FeedbackContext = createContext<FeedbackContextValue | null>(null);

export function useFeedback(): FeedbackContextValue {
  const ctx = useContext(FeedbackContext);
  if (!ctx) {
    throw new Error('useFeedback must be used within FeedbackProvider');
  }
  return ctx;
}
