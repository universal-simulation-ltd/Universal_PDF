// Messages and questions that the shared code raises, routed to whichever
// screens are showing. Never a browser box: it blocks the whole window, can't be
// read twice, and reads "localhost says" in a web view.
//
// The website, the desktop app and the extension answer with
// components/Prompts/WebPrompts.tsx (a card at the foot of the window, and a
// small dialog). The phone screens (src/native/Prompts.tsx) answer with their
// own line and bottom sheets. Code calls `notice()` / `askText()` /
// `askConfirm()` and does not need to know which one it gets. The browser's own
// boxes are left only as the fallback for a message raised before either is up.

type Notifier = (message: string) => void
type TextAsker = (question: string, value: string) => Promise<string | null>
export interface ConfirmQuestion {
  /** A short heading over the message, for a question that needs one. */
  title?: string
  message: string
  /** The confirming button's words: say what it does. */
  confirmLabel: string
  /** A destructive action: the button is red. */
  danger?: boolean
  /** The other button's words, where "Cancel" would be the wrong answer to the question. */
  cancelLabel?: string
}
type Confirmer = (question: ConfirmQuestion) => Promise<boolean>

let notifier: Notifier | null = null
let asker: TextAsker | null = null
let confirmer: Confirmer | null = null

/** The screens showing take over messages while they are mounted. Returns the undo. */
export function setNotifier(fn: Notifier | null): () => void {
  notifier = fn
  return () => {
    if (notifier === fn) notifier = null
  }
}

/** The screens showing take over one-line questions while they are mounted. Returns the undo. */
export function setTextAsker(fn: TextAsker | null): () => void {
  asker = fn
  return () => {
    if (asker === fn) asker = null
  }
}

/** The screens showing take over yes / no questions while they are mounted. Returns the undo. */
export function setConfirmer(fn: Confirmer | null): () => void {
  confirmer = fn
  return () => {
    if (confirmer === fn) confirmer = null
  }
}

/** Tell the user something. */
export function notice(message: string): void {
  if (notifier) notifier(message)
  else window.alert(message)
}

/** Ask for one line of text. Resolves with null when the question is dismissed. */
export function askText(question: string, value = ''): Promise<string | null> {
  if (asker) return asker(question, value)
  return Promise.resolve(window.prompt(question, value))
}

/** Ask yes or no. Resolves with false when the question is dismissed. */
export function askConfirm(question: ConfirmQuestion): Promise<boolean> {
  if (confirmer) return confirmer(question)
  return Promise.resolve(window.confirm(question.title ? `${question.title}\n\n${question.message}` : question.message))
}
