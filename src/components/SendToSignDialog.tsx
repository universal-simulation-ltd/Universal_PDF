import { useState } from 'react'
import { createPortal } from 'react-dom'
import {
  useUniversal,
  useUser,
  useOrg,
  useOrgRole,
  useSignRequests,
  createSignRequest,
  updateSignRequestRecipient,
  SignInDialog,
  Chip,
  ValueChip,
  Radio,
  SelectCheckbox,
  SelectionBar,
  useSelection,
  type SignRequest,
} from '@unisim/sdk'
import { usePdfStore } from '../stores/pdfStore'
import LockedOriginNote from './Lock/LockedOriginNote'
import { useAnnotationStore } from '../stores/annotationStore'
import { storeForSignRequest, currentPdfBytes, removeSignRequestFiles } from '../lib/hostedStore'
import {
  applySignRequestProtection,
  generateAccessPin,
  signRequestLink,
  certLink,
  sendSignRequestEmail,
  signRequestMailto,
  remindSignRequest,
} from '../lib/signRequestClient'
import DialogPanel from './DialogPanel'
import { useT, intlLocale, type MessageKey } from '../i18n'
import { askConfirm } from '../lib/notice'
import { canDeleteFinishedSignRequest, deleteSignRequestRow, isFinishedSignRequest } from '../lib/signDelete'
import { btnPrimary, btnSecondary, btnSecondarySm } from './buttons'

// Human labels for a request's signing state (either-order two-party flow).
// A toned state is a Value chip (the tone fills its key); the neutral one is
// a plain Orbit chip.
const STATUS_UI: Record<string, { label: MessageKey; tone?: 'good' | 'warn' }> = {
  pending: { label: 'sign.send_status_pending' },
  partially_signed: { label: 'sign.send_status_partial', tone: 'warn' },
  signed: { label: 'sign.send_status_completed', tone: 'good' },
  completed: { label: 'sign.send_status_completed', tone: 'good' },
}

const HUB_LOGIN_URL = 'https://app.unisim.co.uk/login'

// The CERTIFIED route ("Certified signature", called Send to sign until
// 2026-10-12), offered on the WEBSITE and in the DESKTOP app as the upgrade
// beside the plain "Send for signature" (SendForSignatureDialog — share the
// file, no account). App.tsx never mounts this in the phone or extension
// builds (lib/accounts.ts). Only the SENDER needs a Universal ID; the signer opens
// the link with none (SignRequestPage / SignRequestGate).
//
// Store the current PDF online (free for everyone —
// its own uncounted 'pdf_sign' budget, migration 0227), mint a
// pdf_sign_requests capability link (?signdoc=<id>), and hand it to the
// recipient — copied, or emailed with the PDF attached via send-sign-request
// (mailto: fallback when that isn't configured). Gated on a signed-in,
// email-verified Universal ID: we never send documents "from" an address the
// user hasn't proven. Backend: 0041 + 0057 + the two Edge Functions.
export default function SendToSignDialog() {
  const t = useT()
  const open = usePdfStore((s) => s.sendToSignOpen)
  const setOpen = usePdfStore((s) => s.setSendToSignOpen)
  const doc = usePdfStore((s) => s.doc)
  const fileName = usePdfStore((s) => s.fileName)
  // A sign request must have at least one "Sign here" box so the signer knows
  // where to sign — gate the store step on it.
  const hasSignHereBox = useAnnotationStore((s) => s.annotations.some((a) => a.type === 'sigfield'))
  // Storing is a point of no return for redactions, exactly as export is: the
  // stored copy is the same flattened bytes, so the rasterise-and-rebuild pass
  // removes the underlying text for good. This gate used to live on the Export
  // modal's "Send to sign" button; it belongs to the destructive action, not to
  // whichever surface happens to launch it.
  const isXfa = usePdfStore((s) => s.isXfa)
  const redactCount = useAnnotationStore(
    (s) => s.annotations.filter((a) => a.type === 'redact').length
  )
  const needsRedactConfirm = !isXfa && redactCount > 0
  const [redactConfirm, setRedactConfirm] = useState('')
  const redactConfirmed = !needsRedactConfirm || redactConfirm.trim().toLowerCase() === 'redact'

  const { supabase, session, activeOrgId } = useUniversal()
  // A signed-in ID with a company sends from it; one with no company sends a
  // PERSONAL request (migration 0228). Only a SUCCESSFUL empty read counts as
  // "no company" — a failed or pending read is unknown, and sending waits
  // rather than guessing, because the server files the copy by the real answer.
  const { orgs, loading: orgsLoading, error: orgsError } = useOrg()
  const noCompany = !orgsLoading && !orgsError && orgs.length === 0
  const canSendFrom = noCompany || !!activeOrgId
  const { user } = useUser()
  const userId = session?.user?.id ?? null
  // The company's requests plus any personal ones (sent before the ID joined a
  // company, or the only kind it has) — the SDK lists both since 0.176.
  const { requests, loading: listLoading, refresh: refreshList } = useSignRequests()

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [signInOpen, setSignInOpen] = useState(false)
  const [verifyInfo, setVerifyInfo] = useState<string | null>(null)
  // The request minted in this dialog session. Two parties: the recipient link
  // is copied/emailed out; the requester link is the sender's own "Sign your
  // part" (either-order counter-signing). certId → the public certificate page.
  const [minted, setMinted] = useState<{
    id: string; certId: string | null; recipientLink: string; requesterLink: string | null; docName: string
  } | null>(null)
  const [copied, setCopied] = useState(false)
  const [email, setEmail] = useState('')
  const [emailState, setEmailState] = useState<'idle' | 'sending' | 'sent' | 'mailto'>('idle')

  // ⚠️ WHO CAN OPEN THE DOCUMENT — the one choice on this dialog that changes
  // what the link is. Unprotected, the party token is a BEARER credential:
  // whoever holds the URL is the signer, so a forwarded email signs the
  // contract. Protected, the recipient has to prove they can read the address
  // it was addressed to before the document exists for them at all.
  //
  // Not labelled "secure" / "non-secure". The property is what the sender needs
  // to weigh, and a grade invites them to pick the flattering one without
  // reading. Migration 0131 has the threat model.
  const [protect, setProtect] = useState(false)
  // Generated, never typed. See `generateAccessPin` — the sender is shown it
  // once here and has to pass it on by phone; only its hash is stored, so it
  // cannot be looked up again afterwards.
  const [usePin, setUsePin] = useState(false)
  const [pin, setPin] = useState<string | null>(null)
  // The address baked into a protected request at mint time, lower-cased. Null
  // for an unprotected one, where the address is free to change.
  const [normalizedEmailAtMint, setNormalizedEmailAtMint] = useState<string | null>(null)

  // Per request: what the last Remind said (kept while the dialog is open).
  // ⚠️ Above the early return, like every hook here: below it, closing the
  // dialog rendered one hook fewer and React took the whole page down
  // ("Rendered fewer hooks than expected", e2e/send-for-signature).
  const [reminders, setReminders] = useState<Record<string, { busy?: boolean; text?: string; ok?: boolean }>>({})
  // Per request: why its Revoke or Delete did not go through. Shown in the row,
  // where the person is looking: the dialog's own error line sits above the
  // list and is off screen once there are more than a few requests.
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({})
  // Select several, then act (new-universal-app.md §2; SDK 0.227): a tick box
  // on every request that can still be revoked, Select all, then the count,
  // Delete selected and Clear. Delete, not Remove: each one goes for good —
  // its links stop working and its stored copy is deleted, exactly what the
  // row's own Revoke does. A finished request has no tick box (and no Revoke):
  // its certificate is the record of the signing, kept until the date on it.
  // Above the early return, like every hook here.
  const isDone = isFinishedSignRequest
  const sel = useSelection(requests.filter((r) => !isDone(r)).map((r) => r.id))
  // A finished request can still be deleted early, one at a time and after a
  // warning, by an owner or admin of its company, or by the sender of a
  // personal one (the owner's decision, 2027-01-01; the platform enforces it,
  // 0439). A member is shown no Delete, and neither is anyone while the role
  // read is out or failed.
  const orgRole = useOrgRole()
  const canDeleteDone = (r: SignRequest) =>
    canDeleteFinishedSignRequest(r, {
      userId,
      activeOrgId,
      role: orgRole.role,
      roleUnknown: orgRole.loading || !!orgRole.error,
    })
  if (!open) return null

  const signedIn = !!session?.user && session.user.is_anonymous !== true
  const emailVerified = !!session?.user?.email_confirmed_at

  function close() {
    setOpen(false)
    setError(null)
    setVerifyInfo(null)
    setMinted(null)
    setCopied(false)
    setEmail('')
    setEmailState('idle')
    setRedactConfirm('')
    setProtect(false)
    setUsePin(false)
    setPin(null)
    setNormalizedEmailAtMint(null)
  }

  // ── Email-verification gate ──
  async function onResendConfirmation() {
    if (!user?.email || busy) return
    setBusy(true)
    setError(null)
    try {
      const { error: err } = await supabase.auth.resend({ type: 'signup', email: user.email })
      setVerifyInfo(err ? err.message : t('sign.send_confirmation_resent', { email: user.email }))
    } finally {
      setBusy(false)
    }
  }

  async function onRecheckVerified() {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      // The confirmation link lands on the hub; pull a fresh session here so
      // email_confirmed_at updates without a reload.
      await supabase.auth.refreshSession()
      const { data } = await supabase.auth.getUser()
      if (!data.user?.email_confirmed_at) {
        setVerifyInfo(t('sign.send_not_verified'))
      } else {
        setVerifyInfo(null)
      }
    } finally {
      setBusy(false)
    }
  }

  // ── Store + mint the link ──
  async function onCreateLink() {
    if (!doc || !canSendFrom || busy) return
    // ⚠️ The stored address is the ONE thing the gate compares against, so a
    // protected request cannot be minted without it. Filling it in later is not
    // an option worth offering: it has to be right before the link exists.
    if (protect && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError(t('sign.send_protect_needs_email'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      const stored = await storeForSignRequest(
        supabase,
        noCompany || !activeOrgId ? { userId: userId ?? '' } : { orgId: activeOrgId },
      )
      if (!stored.ok || !stored.uploadId) {
        // 'storage_full' is the suite-wide safety cap (0227), not this
        // person's doing — the generic "could not store" is the honest answer.
        setError(!stored.error || stored.error === 'storage_full' ? t('sign.could_not_store') : stored.error)
        return
      }
      const req = await createSignRequest(supabase, {
        // null = a personal request (platform 0228, SDK 0.176).
        orgId: noCompany || !activeOrgId ? null : activeOrgId,
        uploadId: stored.uploadId,
        docName: stored.fileName ?? fileName ?? 'document.pdf',
        requesterEmail: user?.email ?? '',
        recipientEmail: email.trim() || undefined,
      })
      if (!req.ok || !req.requestId) {
        setError(req.error ?? t('sign.send_could_not_create'))
        return
      }
      // ⚠️ Applied BEFORE the link is shown, and a failure here abandons the
      // whole request rather than handing over an unprotected link the sender
      // believes is protected. That silent downgrade is the worst thing this
      // dialog could do.
      let mintedPin: string | null = null
      if (protect) {
        mintedPin = usePin ? generateAccessPin() : null
        const applied = await applySignRequestProtection(supabase, req.requestId, {
          requireVerification: true,
          pin: mintedPin,
        })
        if (!applied.ok) {
          setError(t('sign.send_could_not_protect', { error: applied.error ?? t('sign.send_unknown_error') }))
          return
        }
      }
      setPin(mintedPin)
      setNormalizedEmailAtMint(protect ? email.trim().toLowerCase() : null)

      const recipient = req.parties?.find((p) => p.role === 'recipient')
      const requester = req.parties?.find((p) => p.role === 'requester')
      setMinted({
        id: req.requestId,
        certId: req.certId ?? null,
        recipientLink: signRequestLink(recipient?.token ?? ''),
        requesterLink: requester ? signRequestLink(requester.token) : null,
        docName: stored.fileName ?? 'document.pdf',
      })
      refreshList()
    } finally {
      setBusy(false)
    }
  }

  async function onCopyLink() {
    if (!minted) return
    try {
      await navigator.clipboard.writeText(minted.recipientLink)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setError(t('sign.send_could_not_copy'))
    }
  }

  // ── Email it ──
  async function onSendEmail() {
    if (!minted || busy) return
    const to = email.trim()
    // ⚠️ On a protected request the stored address is what the gate compares
    // against, and it was fixed when the link was minted. Emailing it somewhere
    // else would send a link its recipient can never open — a silent dead end
    // that looks exactly like a broken link.
    if (protect && normalizedEmailAtMint && to.toLowerCase() !== normalizedEmailAtMint) {
      setError(t('sign.send_locked_to', { email: normalizedEmailAtMint }))
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      setError(t('sign.send_invalid_email'))
      return
    }
    setBusy(true)
    setError(null)
    setEmailState('sending')
    try {
      // Record who it went to (best-effort), then send with the PDF attached.
      updateSignRequestRecipient(supabase, minted.id, to).catch(() => {})
      // ⚠️ NO ATTACHMENT ON A PROTECTED REQUEST, and this is the line that
      // makes the protection mean anything. The whole point is that the
      // document does not open until the recipient proves the address is
      // theirs; attaching the same PDF to the same email hands it over
      // unconditionally to anyone the message is forwarded to, gate or no gate.
      let bytes: Uint8Array | undefined
      if (protect) {
        bytes = undefined
      } else {
        try {
          bytes = (await currentPdfBytes()).bytes
        } catch {
          bytes = undefined // attachment is a bonus; the link is the substance
        }
      }
      const res = await sendSignRequestEmail(supabase, {
        to,
        link: minted.recipientLink,
        docName: minted.docName,
        senderName: user?.email ?? undefined,
        bytes,
      })
      if (res.ok) {
        setEmailState('sent')
        refreshList()
      } else if (res.code === 'not_configured') {
        // No email provider on the server — open a prefilled draft instead.
        window.location.href = signRequestMailto({ to, docName: minted.docName, link: minted.recipientLink })
        setEmailState('mailto')
      } else {
        setEmailState('idle')
        setError(res.error ?? t('sign.send_could_not_email'))
      }
    } finally {
      setBusy(false)
    }
  }

  async function onRemind(req: SignRequest) {
    setReminders((m) => ({ ...m, [req.id]: { busy: true } }))
    const res = await remindSignRequest(supabase, req.id)
    const when = res.nextAt
      ? new Date(res.nextAt).toLocaleString(intlLocale(t.lang), { dateStyle: 'medium', timeStyle: 'short' })
      : ''
    const text = res.ok
      ? t('sign.send_reminded')
      : res.code === 'too_soon' && when
        ? t('sign.send_remind_too_soon', { time: when })
        : res.code === 'no_recipient'
          ? t('sign.send_remind_no_email')
          : t('sign.send_remind_failed')
    setReminders((m) => ({ ...m, [req.id]: { text, ok: res.ok } }))
    if (res.code === 'completed' || res.code === 'expired') refreshList()
  }

  /** Delete one request: the row goes first (every party link with it), then
   *  the copy it was sent with. Its signed copies are the platform's to remove:
   *  deleting the row queues them for the nightly clean-up, and a browser may
   *  not delete them. Null, or what went wrong, in the app's words when the
   *  platform refused (only an owner or admin deletes a signed document). */
  async function revokeOne(req: SignRequest): Promise<string | null> {
    const res = await deleteSignRequestRow(supabase, req.id)
    if (!res.ok) {
      if (!res.refused) return res.error || t('sign.send_could_not_revoke')
      // The list on screen was out of date (a role changed, say): read it again.
      orgRole.refresh()
      return t('sign.send_delete_signed_refused')
    }
    if (minted?.id === req.id) setMinted(null)
    // A deleted request's document is not kept: nothing else stores PDFs.
    removeSignRequestFiles(supabase, req.upload_id).catch(() => {})
    return null
  }

  async function onRevoke(req: SignRequest) {
    if (busy) return
    setBusy(true)
    setError(null)
    setRowErrors({})
    try {
      const failed = await revokeOne(req)
      if (failed) {
        setRowErrors({ [req.id]: failed })
        // The line is added under the row: bring it on screen if that put it below the fold.
        window.setTimeout(() => {
          document.querySelector(`[data-sign-request="${CSS.escape(req.id)}"] [role="alert"]`)?.scrollIntoView({ block: 'nearest' })
        }, 0)
      }
      else refreshList()
    } finally {
      setBusy(false)
    }
  }

  /** Delete a fully signed request early: asked first, in the app's own dialog. */
  async function onDeleteSigned(req: SignRequest) {
    if (busy) return
    const yes = await askConfirm({
      title: t('sign.send_delete_signed_title'),
      message: t('sign.send_delete_signed_body'),
      confirmLabel: t('sign.send_delete_many_button'),
      cancelLabel: t('sign.send_delete_signed_keep'),
      danger: true,
    })
    if (yes) await onRevoke(req)
  }

  // Delete selected: each ticked request the way its own Revoke goes, one
  // after another; the ones that fail stay ticked and are counted.
  async function onRevokeMany(ids: string[]) {
    setBusy(true)
    setError(null)
    setRowErrors({})
    const failed: string[] = []
    try {
      for (const id of ids) {
        const req = requests.find((r) => r.id === id)
        if (!req) continue
        const err = await revokeOne(req)
        if (err) failed.push(err)
      }
    } finally {
      refreshList()
      setBusy(false)
    }
    if (failed.length) setError(t('sign.send_delete_many_failed', { count: failed.length, error: failed[0] }))
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/50 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]"
      onMouseDown={(e) => { if (e.target === e.currentTarget) close() }}
    >
      {/* ⚠️ One box that scrolls would take the title and the Close button with
          it. This is a flex column capped at the viewport instead, with the
          title row pinned OUTSIDE the scrolling body.
          `max-h-[min(100%,100dvh)]`: 100% is the overlay's content box and
          100dvh shrinks with iOS's browser chrome, so min() takes whichever is
          actually visible — a `vh` cap does not, because `vh` is the LARGE
          viewport on iOS. */}
      <DialogPanel label={t('sign.certified_title')} onEscape={close} className="flex w-full max-w-lg max-h-[min(100%,100dvh)] flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-bold text-slate-900">{t('sign.certified_title')}</h2>
          <button onClick={close} aria-label={t('sign.close')} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" /></svg>
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          <p className="text-xs text-slate-500">
            {t('sign.send_intro')}
          </p>
          <p className="text-[11px] text-slate-400">
            {t('sign.send_legal')}
          </p>
          <LockedOriginNote kind="send" />

          {!signedIn ? (
            /* ── Step 0: create / sign in with a Universal ID ── */
            <div className="rounded-xl border border-orange-200 bg-white p-4">
              <p className="text-sm text-slate-700">
                {t.rich('sign.send_needs_id', { id: <strong>Universal ID</strong> })}
              </p>
              <button
                type="button"
                onClick={() => setSignInOpen(true)}
                className={`${btnPrimary} mt-3`}
              >
                {t('sign.send_create_id')}
              </button>
              <SignInDialog
                open={signInOpen}
                onClose={() => setSignInOpen(false)}
                hubLoginHref={HUB_LOGIN_URL}
                initialMode="signup"
              />
            </div>
          ) : !emailVerified ? (
            /* ── Verification gate: never send documents from an unproven address ── */
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
              <p className="text-sm font-semibold text-amber-900">{t('sign.send_verify_title')}</p>
              <p className="mt-1 text-xs text-amber-800">
                {t.rich('sign.send_verify_body', { email: <strong>{user?.email}</strong> })}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={onResendConfirmation}
                  disabled={busy}
                  className={btnPrimary}
                >
                  {t('sign.send_resend')}
                </button>
                <button
                  type="button"
                  onClick={onRecheckVerified}
                  disabled={busy}
                  className={btnSecondary}
                >
                  {t('sign.send_recheck')}
                </button>
              </div>
              {verifyInfo && <p className="mt-2 text-xs text-amber-800">{verifyInfo}</p>}
            </div>
          ) : (
            <>
              {/* ── Step 1: store + mint the link ── */}
              <div className="rounded-xl border border-orange-200 bg-white p-4">
                <span className="text-sm font-semibold text-slate-900">{t('sign.send_step1')}</span>

                {!doc ? (
                  <p className="mt-2 text-xs text-slate-500">{t('sign.send_open_pdf_first')}</p>
                ) : !minted && !hasSignHereBox ? (
                  <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
                    <p className="text-sm font-medium text-amber-900">{t('sign.send_add_box_first')}</p>
                    <p className="mt-1 text-xs text-amber-800">
                      {t.rich('sign.send_add_box_body', {
                        menu: <strong>{t('sign.menu_sign')} ▾</strong>,
                        item: <strong>{t('sign.menu_place_box')}</strong>,
                      })}
                    </p>
                  </div>
                ) : minted ? (
                  <div className="mt-3">
                    <p className="text-xs text-slate-500">
                      {protect
                        ? t.rich('sign.send_only_recipient', { email: <strong>{email.trim()}</strong>, doc: <strong>{minted.docName}</strong> })
                        : t.rich('sign.send_anyone', { doc: <strong>{minted.docName}</strong> })}
                    </p>

                    {/* ⚠️ SHOWN ONCE AND NEVER AGAIN. Only a salted hash is
                        stored, so this dialog is the only place this PIN will
                        ever exist — reopening the request cannot bring it back.
                        Said plainly, because a sender who assumes they can look
                        it up later locks their own recipient out. */}
                    {pin && (
                      <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
                        <p className="text-xs font-medium text-amber-900">
                          {t('sign.send_pin_title')}
                        </p>
                        <div className="mt-1.5 text-2xl font-bold tracking-[0.3em] text-amber-900 tabular-nums">{pin}</div>
                        <p className="mt-1.5 text-xs text-amber-800">
                          {t('sign.send_pin_body')}
                        </p>
                      </div>
                    )}
                    <div className="mt-2 flex items-center gap-2">
                      <input
                        readOnly
                        value={minted.recipientLink}
                        onFocus={(e) => e.currentTarget.select()}
                        className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs text-slate-700"
                      />
                      <button
                        type="button"
                        onClick={onCopyLink}
                        className={`${btnSecondarySm} shrink-0`}
                      >
                        {copied ? t('sign.send_copied') : t('sign.send_copy_link')}
                      </button>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-3">
                      {minted.requesterLink && (
                        <a
                          href={minted.requesterLink}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-orange-700 hover:text-orange-800"
                        >
                          {t('sign.send_sign_your_part')}
                        </a>
                      )}
                      {minted.certId && (
                        <a
                          href={certLink(minted.certId)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-700"
                        >
                          {t('sign.send_view_cert')}
                        </a>
                      )}
                    </div>
                  </div>
                ) : (
                  <>
                  {needsRedactConfirm && (
                    <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3">
                      <p className="text-sm font-medium text-red-900">
                        {t.plural('sign.send_redactions', redactCount)}
                      </p>
                      <p className="mt-1 text-xs text-red-800">
                        {t.rich('sign.send_redact_body', { word: <strong>REDACT</strong> })}
                      </p>
                      <input
                        value={redactConfirm}
                        onChange={(e) => setRedactConfirm(e.target.value)}
                        placeholder="REDACT"
                        className="mt-2 w-full rounded-lg border border-red-300 px-2.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-400"
                      />
                    </div>
                  )}
                  {/* ⚠️ WHO CAN OPEN IT — asked BEFORE the link is minted,
                      because the answer is baked into the request row and there
                      is no member-facing way to change it afterwards. */}
                  <div className="mt-3 rounded-lg border border-slate-200 p-3">
                    <div className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500">
                      {t('sign.send_who_can_open')}
                    </div>
                    <label className="flex cursor-pointer items-start gap-2.5">
                      <Radio name="sign-protect" checked={!protect} onChange={() => setProtect(false)} disabled={busy} className="mt-0.5 shrink-0" />
                      <span className="min-w-0">
                        <span className="block text-sm text-slate-900">{t('sign.send_anyone_label')}</span>
                        <span className="block text-xs text-slate-500">
                          {t('sign.send_anyone_hint')}
                        </span>
                      </span>
                    </label>
                    <label className="mt-2.5 flex cursor-pointer items-start gap-2.5">
                      <Radio name="sign-protect" checked={protect} onChange={() => setProtect(true)} disabled={busy} className="mt-0.5 shrink-0" />
                      <span className="min-w-0">
                        <span className="block text-sm text-slate-900">{t('sign.send_only_label')}</span>
                        <span className="block text-xs text-slate-500">
                          {t('sign.send_only_hint')}
                        </span>
                      </span>
                    </label>

                    {protect && (
                      <div className="mt-3 border-t border-slate-100 pt-3">
                        <label className="block text-xs font-medium text-slate-700" htmlFor="sign-recipient">
                          {t('sign.send_recipient_email')}
                        </label>
                        <input
                          id="sign-recipient"
                          type="email"
                          inputMode="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          disabled={busy}
                          placeholder="signer@example.com"
                          className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm focus:border-orange-700 focus:outline-none focus:ring-1 focus:ring-orange-700"
                        />
                        <p className="mt-1 text-xs text-slate-500">
                          {t('sign.send_code_always_here')}
                        </p>

                        <label className="mt-3 flex cursor-pointer items-start gap-2.5">
                          <input
                            type="checkbox"
                            checked={usePin}
                            onChange={(e) => setUsePin(e.target.checked)}
                            disabled={busy}
                            className="mt-0.5 h-4 w-4 shrink-0 accent-orange-700"
                          />
                          <span className="min-w-0">
                            <span className="block text-sm text-slate-900">{t('sign.send_also_pin')}</span>
                            {/* The email code proves somebody can read that
                                mailbox. Only a secret that never travels by
                                email covers the mailbox itself being read by
                                someone else. */}
                            <span className="block text-xs text-slate-500">
                              {t('sign.send_also_pin_hint')}
                            </span>
                          </span>
                        </label>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={onCreateLink}
                    disabled={busy || !redactConfirmed || !canSendFrom}
                    className={`${btnPrimary} mt-3 w-full`}
                  >
                    {busy ? t('sign.send_storing') : t('sign.send_store_create')}
                  </button>
                  </>
                )}
              </div>

              {/* ── Step 2: email it ── */}
              <div className={`rounded-xl border p-4 ${minted ? 'border-slate-200 bg-white' : 'border-slate-200 bg-slate-50 opacity-60'}`}>
                <span className="text-sm font-semibold text-slate-900">{t('sign.send_step2')}</span>
                <p className="mt-1 text-xs text-slate-500">
                  {t('sign.send_step2_hint')}
                </p>
                {emailState === 'sent' ? (
                  <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-700">
                    {t('sign.send_sent_to', { to: email.trim(), email: user?.email ?? '' })}
                  </p>
                ) : emailState === 'mailto' ? (
                  <p className="mt-3 rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-600">
                    {t('sign.send_mailto')}
                  </p>
                ) : (
                  <div className="mt-3 flex items-center gap-2">
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="signer@example.com"
                      disabled={!minted}
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2.5 py-2 text-sm outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500 disabled:bg-slate-100"
                    />
                    <button
                      type="button"
                      onClick={onSendEmail}
                      disabled={!minted || busy || !email.trim()}
                      className={`${minted ? btnPrimary : btnSecondary} shrink-0`}
                    >
                      {emailState === 'sending' ? t('sign.sending') : t('sign.send_send')}
                    </button>
                  </div>
                )}
              </div>

              {error && <p className="text-sm text-rose-600">{error}</p>}

              {/* ── The sender's requests ── */}
              <div>
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">{t('sign.send_your_requests')}</p>
                {listLoading ? (
                  <p className="text-xs text-slate-400">{t('sign.loading')}</p>
                ) : requests.length === 0 ? (
                  <p className="text-xs text-slate-400">{t('sign.none_yet')}</p>
                ) : (
                  <>
                  <SelectionBar
                    sel={sel}
                    noun={{ one: t('sign.send_noun_one'), other: t('sign.send_noun_other') }}
                    confirm={(_message, count) =>
                      askConfirm({
                        message: t.plural('sign.send_delete_many', count),
                        confirmLabel: t('sign.send_delete_many_button'),
                        danger: true,
                      })
                    }
                    onDelete={onRevokeMany}
                    className="mb-2"
                  />
                  <ul className="space-y-2">
                    {requests.map((r) => {
                      const ui = STATUS_UI[r.status] ?? STATUS_UI.pending
                      const done = isDone(r)
                      const expired = new Date(r.expires_at).getTime() < Date.now()
                      const reminder = reminders[r.id]
                      return (
                        <li key={r.id} className="rounded-lg border border-slate-200 bg-slate-50 p-2" data-sign-request={r.id}>
                         <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                          {done ? (
                            // Lines the names up with the rows that have a tick box.
                            <span className="w-5 shrink-0" aria-hidden="true" />
                          ) : (
                            <SelectCheckbox
                              checked={sel.has(r.id)}
                              onChange={() => sel.toggle(r.id)}
                              label={t('sign.send_select_aria', { name: r.doc_name || 'document.pdf' })}
                              className="shrink-0"
                            />
                          )}
                          <span className="min-w-[7rem] flex-1">
                            <span className="block truncate text-xs font-medium text-slate-700">{r.doc_name || 'document.pdf'}</span>
                            <span className="block text-[10px] text-slate-400">
                              {r.recipient_email ? `${t('sign.send_to_recipient', { email: r.recipient_email })} · ` : ''}{new Date(r.created_at).toLocaleDateString(intlLocale(t.lang))}
                            </span>
                          </span>
                          {ui.tone
                            ? <ValueChip size="sm" tone={ui.tone} className="shrink-0">{t(ui.label)}</ValueChip>
                            : <Chip size="sm" className="shrink-0">{t(ui.label)}</Chip>}
                          {r.cert_id && (
                            <a
                              href={certLink(r.cert_id)}
                              target="_blank"
                              rel="noreferrer"
                              className={`${btnSecondarySm} shrink-0`}
                              title={t('sign.send_cert_title')}
                            >
                              {t('sign.send_certificate')}
                            </a>
                          )}
                          {!done && !expired && r.recipient_email && (
                            <button
                              type="button"
                              onClick={() => void onRemind(r)}
                              disabled={reminder?.busy}
                              className="shrink-0 rounded-md px-2 py-1.5 text-xs font-semibold text-orange-700 hover:underline disabled:opacity-50"
                              title={t('sign.send_remind_title')}
                              data-testid="remind-signer"
                            >
                              {reminder?.busy ? t('sign.send_reminding') : t('sign.send_remind')}
                            </button>
                          )}
                          {!done && (
                            <button
                              onClick={() => onRevoke(r)}
                              disabled={busy}
                              className="shrink-0 rounded-md px-2 py-1.5 text-xs font-medium text-slate-400 hover:text-rose-600 disabled:opacity-50"
                              title={t('sign.send_revoke_title')}
                            >
                              {t('sign.send_revoke')}
                            </button>
                          )}
                          {done && canDeleteDone(r) && (
                            <button
                              type="button"
                              onClick={() => void onDeleteSigned(r)}
                              disabled={busy}
                              className="shrink-0 rounded-md px-2 py-1.5 text-xs font-medium text-slate-400 hover:text-rose-600 disabled:opacity-50"
                              data-testid="delete-signed"
                            >
                              {t('sign.send_delete_many_button')}
                            </button>
                          )}
                         </div>
                          {reminder?.text && (
                            <p role="status" className={`mt-1 text-[11px] ${reminder.ok ? 'text-emerald-700' : 'text-amber-800'}`}>
                              {reminder.text}
                            </p>
                          )}
                          {rowErrors[r.id] && (
                            <p role="alert" data-testid="request-error" className="mt-1 text-[11px] text-rose-600">
                              {rowErrors[r.id]}
                            </p>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </DialogPanel>
    </div>,
    document.body,
  )
}
