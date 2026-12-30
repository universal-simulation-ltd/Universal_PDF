import { useEffect, useRef, type ComponentPropsWithoutRef, type RefObject } from 'react'

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

interface Props extends ComponentPropsWithoutRef<'div'> {
  /** The dialog's title, read out when it opens. */
  label: string
  /** Escape. Leave it out where the dialog has its own Escape rule. */
  onEscape?: () => void
  /** For a caller that measures the panel itself. */
  panelRef?: RefObject<HTMLDivElement>
}

/**
 * The white panel of a modal, saying that it is one: role, name, focus moved
 * into it on open and back to the opener on close, Tab kept inside, and Escape
 * to close. The backdrop and the layout stay with the caller.
 *
 * It answers keys only while it is the front dialog: a question opened on top
 * of it (WebPrompts, the unsaved-changes question) has its own Escape, and one
 * press must not close both.
 */
export default function DialogPanel({ label, onEscape, panelRef, children, ...rest }: Props) {
  const own = useRef<HTMLDivElement>(null)
  const ref = panelRef ?? own
  const escape = useRef(onEscape)
  escape.current = onEscape

  useEffect(() => {
    const panel = ref.current
    if (!panel) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    // A field with autoFocus already has it, and keeps it.
    if (!panel.contains(document.activeElement)) panel.focus({ preventScroll: true })
    const openedBefore = new Set(document.querySelectorAll('[aria-modal="true"]'))

    function onKey(e: KeyboardEvent) {
      if (!panel || e.defaultPrevented || e.isComposing) return
      if (e.key !== 'Escape' && e.key !== 'Tab') return
      for (const other of document.querySelectorAll('[aria-modal="true"]')) {
        if (!openedBefore.has(other)) return
      }
      if (e.key === 'Escape') {
        if (!escape.current) return
        e.preventDefault()
        e.stopPropagation()
        escape.current()
        return
      }
      const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null)
      const active = document.activeElement
      const first = items[0] ?? panel
      const last = items[items.length - 1] ?? panel
      if (e.shiftKey ? active === first || active === panel || !panel.contains(active) : active === last || !panel.contains(active)) {
        e.preventDefault()
        ;(e.shiftKey ? last : first).focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      if (opener?.isConnected) opener.focus({ preventScroll: true })
    }
  }, [ref])

  return (
    <div {...rest} ref={ref} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} data-dialog-panel="">
      {children}
    </div>
  )
}
