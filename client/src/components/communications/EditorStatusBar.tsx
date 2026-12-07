/**
 * Editor status bar
 *
 * One-line footer under a message editor: how many dynamic `{{variables}}` are in use and how long
 * the text is. Shared by the email body and the WhatsApp message.
 */

import { AppIcon } from './AppIcon'
import { Braces } from 'lucide-react'

export function EditorStatusBar({
  variables, characters, limit, quiet,
}: { variables: number; characters: number; limit?: number; /** Hide the "0 dynamic variables" text until a variable is used. */ quiet?: boolean }) {
  const over = limit !== undefined && characters > limit
  return (
    <div className="flex items-center justify-between gap-3 px-3 py-1.5 border-t border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-800/40 text-[11px] text-gray-500 dark:text-gray-400">
      {quiet && variables === 0 ? <span /> : (
        <span className="inline-flex items-center gap-1.5">
          <AppIcon icon={Braces} size="xs" className="text-[#13C296]" />
          {variables} dynamic variable{variables === 1 ? '' : 's'} active
        </span>
      )}
      <span className={over ? 'font-semibold text-red-500' : ''}>
        {characters}{limit !== undefined ? ` / ${limit}` : ''} character{characters === 1 ? '' : 's'}
      </span>
    </div>
  )
}
