import { useEffect, useId, useRef, useState } from 'react'
import { useT } from '../../i18n'
import { setConfirmer, setNotifier, setTextAsker, type ConfirmQuestion } from '../../lib/notice'
import { btnDanger, btnPrimary, btnSecondary, CheckIcon, Key } from '../buttons'

// What `notice()`, `askText()` and `askConfirm()` (lib/notice) look like on the
// website and the desktop app: a card at the foot of the window for a message,
// a small dialog for a question. Mounted once, in main.tsx, beside whichever
// page is showing. The phone screens have their own (src/native/Prompts.tsx).

// `id` keys the dialog, so a question that replaces another starts fresh.
type Question = { id: number } & (
  | { kind: 'confirm'; q: ConfirmQuestion; resolve: (yes: boolean) => void }
  | { kind: 'text'; message: string; value: string; resolve: (answer: string | null) => void }
)

/** Long enough to read twice; a pointer resting on the card holds it. */
const showFor = (message: string) => 8000 + message.length * 80

export default function WebPrompts() {
  const [said, setSaid] = useState<{ id: number; message: string } | null>(null)
  const [question, setQuestion] = useState<Question | null>(null)
  const open = useRef<Question | null>(null)

  useEffect(() => {
    let id = 0
    const ask = (next: Question) => {
      // One at a time: a new question answers the open one "no".
      const old = open.current
      open.current = next
      setQuestion(next)
      if (old?.kind === 'confirm') old.resolve(false)
      else old?.resolve(null)
    }
    const offs = [
      setNotifier((message) => setSaid({ id: ++id, message })),
      setTextAsker((message, value) => new Promise((resolve) => ask({ id: ++id, kind: 'text', message, value, resolve }))),
      setConfirmer((q) => new Promise((resolve) => ask({ id: ++id, kind: 'confirm', q, resolve }))),
    ]
    return () => offs.forEach((off) => off())
  }, [])

  function answer(yes: boolean, text = '') {
    const q = open.current
    if (!q) return
    open.current = null
    setQuestion(null)
    if (q.kind === 'confirm') q.resolve(yes)
    else q.resolve(yes ? text : null)
  }

  return (
    <>
      {question && <QuestionBox key={question.id} question={question} onAnswer={answer} />}
      {said && <Said key={said.id} message={said.message} onClose={() => setSaid(null)} />}
    </>
  )
}

function Said({ message, onClose }: { message: string; onClose: () => void }) {
  const t = useT()
  const [held, setHeld] = useState(false)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    if (held) return
    const timer = window.setTimeout(() => close.current(), showFor(message))
    return () => window.clearTimeout(timer)
  }, [held, message])
  return (
    // Above every dialog (the exit question is z-[80]): most of these messages
    // are about the dialog that is open. Clear of the phone-width tool bar.
    <div className="fixed inset-x-0 bottom-[calc(5rem_+_env(safe-area-inset-bottom))] md:bottom-14 z-[140] flex justify-center px-4 pointer-events-none">
      <div
        role="alert"
        data-notice
        onPointerEnter={() => setHeld(true)}
        onPointerLeave={() => setHeld(false)}
        onFocus={() => setHeld(true)}
        onBlur={() => setHeld(false)}
        className="pointer-events-auto flex w-full max-w-lg items-start gap-2 relative overflow-hidden rounded-xl border border-slate-200 bg-white py-2.5 pl-4 pr-2 text-sm text-slate-800 shadow-2xl"
      >
        <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-orange-600" />
        <p className="min-w-0 flex-1 max-h-[40vh] overflow-y-auto whitespace-pre-line break-words py-1">{message}</p>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('app.dismiss')}
          title={t('app.dismiss')}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800"
        >
          <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
            <path d="m4 4 8 8M12 4l-8 8" />
          </svg>
        </button>
      </div>
    </div>
  )
}

function QuestionBox({ question, onAnswer }: { question: Question; onAnswer: (yes: boolean, text?: string) => void }) {
  const t = useT()
  const id = useId()
  const box = useRef<HTMLFormElement>(null)
  const [text, setText] = useState(question.kind === 'text' ? question.value : '')
  const danger = question.kind === 'confirm' && !!question.q.danger

  // Focus goes in, stays in, and goes back where it was.
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null
    const first = box.current?.querySelector<HTMLElement>('[data-first]')
    first?.focus({ preventScroll: true })
    if (first instanceof HTMLInputElement) first.select()
    return () => {
      if (from?.isConnected) from.focus({ preventScroll: true })
    }
  }, [])

  // Capture phase, and stopped: the page's own shortcuts and the dialog
  // underneath listen on the window too, and Escape must close this one only.
  const answer = useRef(onAnswer)
  answer.current = onAnswer
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopImmediatePropagation()
        answer.current(false)
      } else if (e.key === 'Tab') {
        const stops = [...(box.current?.querySelectorAll<HTMLElement>('button, input') ?? [])]
        const last = stops[stops.length - 1]
        const inside = box.current?.contains(document.activeElement)
        if (!inside || (e.shiftKey ? document.activeElement === stops[0] : document.activeElement === last)) {
          e.preventDefault()
          ;(e.shiftKey ? last : stops[0])?.focus()
        }
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  const message = question.kind === 'text' ? question.message : question.q.message
  const title = question.kind === 'confirm' ? question.q.title : undefined
  const cancelLabel = (question.kind === 'confirm' ? question.q.cancelLabel : undefined) ?? t('tools.common.cancel')
  return (
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center bg-black/40 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onAnswer(false)
      }}
    >
      <form
        ref={box}
        role={question.kind === 'text' ? 'dialog' : 'alertdialog'}
        aria-modal="true"
        aria-labelledby={title ? `${id}-title` : id}
        aria-describedby={title ? id : undefined}
        data-question={question.kind}
        className="w-full max-w-sm rounded-xl bg-white p-5 shadow-2xl"
        onSubmit={(e) => {
          e.preventDefault()
          onAnswer(true, text)
        }}
      >
        {title && (
          <h2 id={`${id}-title`} data-question-title className="mb-2 text-base font-bold text-slate-900">
            {title}
          </h2>
        )}
        <label id={id} htmlFor={question.kind === 'text' ? `${id}-text` : undefined} className="block whitespace-pre-line text-sm text-slate-800">
          {message}
        </label>
        {question.kind === 'text' && (
          <input
            id={`${id}-text`}
            data-first
            value={text}
            onChange={(e) => setText(e.target.value)}
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            className="mt-3 w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-base outline-none focus:border-orange-600 focus:ring-1 focus:ring-orange-600 sm:text-sm"
          />
        )}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={() => onAnswer(false)} className={btnSecondary}>
            {cancelLabel}
          </button>
          <button type="submit" data-first={question.kind === 'confirm' ? '' : undefined} className={danger ? btnDanger : btnPrimary}>
            {!danger && <Key><CheckIcon /></Key>}
            {question.kind === 'text' ? t('tools.common.done') : question.q.confirmLabel}
          </button>
        </div>
      </form>
    </div>
  )
}
