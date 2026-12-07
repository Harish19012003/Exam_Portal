import { useMemo } from 'react'
import { useToast } from '../ui/Toast'

/** Small toast helper used by the composer pieces (`feedback.success / error / warning`). */
export function useAppFeedback() {
  const { addToast } = useToast()
  return useMemo(() => ({
    success: (message: string) => addToast(message, 'success'),
    error: (message: string) => addToast(message, 'error'),
    warning: (message: string) => addToast(message, 'info'),
    info: (message: string) => addToast(message, 'info'),
  }), [addToast])
}
