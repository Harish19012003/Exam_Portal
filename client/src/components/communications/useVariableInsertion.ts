/**
 * Variable insertion
 *
 * Tracks the last field the user typed in (anything marked `data-variable-target`) and inserts a
 * `{{tag}}` there on request. Used by the composer and by the focus view, each with its own instance.
 *
 *   <div onFocusCapture={rememberTarget}> … fields … </div>
 *   <VariablesPanel onInsert={insertTag} />
 */

import { useRef } from 'react'
import { useAppFeedback } from './useAppFeedback'

export function useVariableInsertion() {
  const feedback = useAppFeedback()
  const lastTargetRef = useRef<HTMLElement | null>(null)

  const rememberTarget = (e: React.FocusEvent) => {
    const target = (e.target as HTMLElement).closest<HTMLElement>('[data-variable-target]')
    if (target) lastTargetRef.current = target
  }

  const reset = () => { lastTargetRef.current = null }

  const insertTag = (name: string) => {
    const el = lastTargetRef.current
    if (!el || !el.isConnected) {
      feedback.warning('Click into the subject or a message first, then pick a variable.')
      return
    }
    el.focus()
    // execCommand keeps undo history and fires the field's normal input event.
    document.execCommand('insertText', false, `{{${name}}}`)
  }

  return { rememberTarget, insertTag, reset }
}
