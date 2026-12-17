import { useEffect, useId, useRef, type ReactNode } from 'react'
import ReactDOM from 'react-dom'
import './communications.css'

interface ModalProps {
  open: boolean
  onClose: () => void
  title?: string
  children: ReactNode
  footer?: ReactNode
  /** Replaces the plain `title` bar — render your own header (a close button is still added). */
  header?: ReactNode
  /** Tailwind justify class for the footer row; defaults to right-aligned. */
  footerJustify?: string
  /** Tighter body / footer padding for dense forms. */
  compact?: boolean
  /** Keep one constant height (tabs of different length don't resize the dialog); the body scrolls. */
  fixedHeight?: boolean
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full' | 'screen'
  /**
   * When true (default), a press on the dimmed backdrop closes the dialog.
   * Turn off for long forms (template composer) so leaving an input/dropdown doesn't dismiss the window.
   */
  closeOnBackdrop?: boolean
}

const sizeMap = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-2xl',
  full: 'max-w-5xl',
  /** Nearly the whole viewport — focus / workspace views. */
  screen: 'max-w-none w-[calc(100vw-2rem)]',
}

/** Open dialogs, oldest first — the last one owns the Escape key. */
const openModals: symbol[] = []

const CloseIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4" aria-hidden="true">
    <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" />
  </svg>
)

/** Dialog shell used by the template composer and its focus view. Capped to 92vw × 90vh and scrolls inside. */
export const Modal = ({
  open, onClose, title, children, footer, header, footerJustify = 'justify-end', compact = false, fixedHeight = false, size = 'md',
  closeOnBackdrop = true,
}: ModalProps) => {
  const overlayRef = useRef<HTMLDivElement>(null)
  const titleId = useId()
  // mousedown+mouseup both on backdrop — avoids closing when a drag starts in a field
  // or when a portaled dropdown dismisses onto the dimmed area mid-click.
  const backdropPressRef = useRef(false)

  // Close on ESC. Only the top-most dialog reacts, so a focus view opened over the composer closes alone.
  useEffect(() => {
    if (!open) return
    const token = Symbol('modal')
    openModals.push(token)
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && openModals[openModals.length - 1] === token) onClose()
    }
    document.addEventListener('keydown', handler)
    return () => {
      document.removeEventListener('keydown', handler)
      openModals.splice(openModals.indexOf(token), 1)
    }
  }, [open, onClose])

  // Restores the previous value (not '') so a modal opened on top of another doesn't unlock the page on close.
  useEffect(() => {
    if (!open) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = previous }
  }, [open])

  if (!open) return null

  const closeButton = (
    <button
      type="button"
      aria-label="Close"
      onClick={onClose}
      className="ct-modal-close absolute top-3 right-3 flex h-8 w-8 items-center justify-center rounded-md transition-colors"
    >
      <CloseIcon />
    </button>
  )

  return ReactDOM.createPortal(
    <div
      ref={overlayRef}
      className="ct-modal-overlay fixed inset-0 z-[1000] flex items-center justify-center p-3 sm:p-4"
      onMouseDown={(e) => {
        backdropPressRef.current = closeOnBackdrop && e.target === overlayRef.current
      }}
      onMouseUp={(e) => {
        if (backdropPressRef.current && closeOnBackdrop && e.target === overlayRef.current) onClose()
        backdropPressRef.current = false
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        className={[
          'ct-modal-panel w-full max-w-[92vw]',
          size === 'screen'
            ? 'flex flex-col h-[calc(100vh-2rem)] max-h-[90vh]'
            : fixedHeight ? 'flex flex-col h-[min(90vh,860px)]' : 'flex flex-col max-h-[90vh]',
          sizeMap[size],
        ].join(' ')}
      >
        {header && <div className="ct-modal-section relative border-b">{header}{closeButton}</div>}
        {!header && title && (
          <div className="ct-modal-section relative flex items-start gap-3 border-b px-6 py-4 pr-12">
            <h2 id={titleId} className="min-w-0 flex-1 line-clamp-2 break-words text-[15px] font-semibold leading-snug" title={title}>{title}</h2>
            {closeButton}
          </div>
        )}

        <div className={`flex-1 min-h-0 overflow-y-auto ${compact ? 'px-4 py-3' : 'px-6 py-4'}`}>{children}</div>

        {footer && (
          <div className={`ct-modal-section flex flex-wrap items-center ${footerJustify} gap-3 border-t ${compact ? 'px-4 py-2.5' : 'px-6 py-4'}`}>
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
