/**
 * Email preview pane
 *
 * From / To / CC / Subject header plus the email body, either fitted to the pane ("Current device")
 * or inside a phone / tablet / laptop frame at its true width. One pane shared by the composer's
 * Preview tab and the focus view; the caller supplies already-resolved text (tags filled in).
 */

import { useEffect, useRef } from 'react'
import { FitEmailFrame, buildEmailDoc, type EmailScheme } from './emailDoc'
import { ScaledDeviceFrame, type PreviewDeviceId } from '../device-preview/devicePreview'

export function EmailPreviewPane({
  senderName, to, cc, subject, html, device, onWidth, scheme = 'light',
}: {
  senderName: string
  to: string
  cc?: string
  subject: string
  html: string
  device: PreviewDeviceId
  /** Reports the pane's live width — what "Current device" means. */
  onWidth?: (width: number) => void
  /** Which colour scheme the email is shown in (its dark-mode styles are forced on or off). */
  scheme?: EmailScheme
}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const doc = buildEmailDoc(html, scheme)

  useEffect(() => {
    const el = rootRef.current
    if (!el || !onWidth) return
    const ro = new ResizeObserver(() => onWidth(Math.round(el.clientWidth)))
    ro.observe(el)
    onWidth(Math.round(el.clientWidth))
    return () => ro.disconnect()
  }, [onWidth])

  const dark = scheme === 'dark'

  return (
    <div ref={rootRef} className={`flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border ${dark ? 'border-gray-700 bg-[#0b1210]' : 'border-gray-200 bg-white'}`}>
      <div className={`flex-shrink-0 space-y-0.5 border-b px-4 py-3 text-[13px] ${dark ? 'border-gray-800 text-gray-300' : 'border-gray-100 text-gray-600'}`}>
        <p><span className={dark ? 'text-gray-500' : 'text-gray-400'}>From:</span> {senderName || 'Sender name'}</p>
        <p><span className={dark ? 'text-gray-500' : 'text-gray-400'}>To:</span> {to || 'Recipient'}</p>
        {cc && <p><span className={dark ? 'text-gray-500' : 'text-gray-400'}>CC:</span> {cc}</p>}
        <p className={`font-semibold ${dark ? 'text-gray-100' : 'text-gray-900'}`}>{subject || 'No subject'}</p>
      </div>
      {device === 'current' ? (
        <FitEmailFrame doc={doc} scheme={scheme} />
      ) : (
        <div className={`min-h-0 flex-1 overflow-auto p-3 ${dark ? 'bg-gray-950/60' : 'bg-gray-100/80'}`}>
          <ScaledDeviceFrame device={device}>
            {({ width, height }) => (
              <iframe title="Email preview" sandbox="" srcDoc={doc} style={{ width, height }} className={`block border-0 ${dark ? 'bg-[#0b1210]' : 'bg-white'}`} />
            )}
          </ScaledDeviceFrame>
        </div>
      )}
    </div>
  )
}
