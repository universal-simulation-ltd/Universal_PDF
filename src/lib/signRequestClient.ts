import { useUniversal } from '@unisim/sdk'
import { hashSecret, randomHex, generateAccessPin } from './signAccessSecret'
import { getT } from '../i18n'
import { publicAppBase } from './appUrl'
import { geoToken } from './geoToken'

// Client wrappers for the "Send to sign" Edge Functions.
//
// - pdf-sign-request  (recipient side): validate the ?signdoc=<token> link,
//   fetch a signed URL for the stored PDF, and submit the signed copy back.
// - send-sign-request (sender side): email the request out with the PDF
//   attached; a 501 not_configured response means "fall back to mailto:".
//
// On a request minted with verification on (migration 0131), three more
// recipient-side actions run BEFORE the document exists as far as the client is
// concerned: `begin` (what the holding page shows), `requestAccessCode` (the
// typed address is compared and a code emailed to the STORED one), and
// `verifyAccess` (code + optional PIN → a session). The session is then required
// by BOTH `load` and `submit`.
//
// Backend: migrations 0057 + 0058 + 0131 and the two functions in
// universal-platform/supabase/functions/.

type Supabase = ReturnType<typeof useUniversal>['supabase']

/** Build a party's signing link for a sign-request party token. It is emailed
 *  to somebody else, so it must be an address THEY can open — see appUrl.ts. */
export function signRequestLink(token: string): string {
  return `${publicAppBase()}?signdoc=${token}`
}

/** Public certificate-page link for a request's cert_id. */
export function certLink(certId: string): string {
  return `${publicAppBase()}?cert=${certId}`
}

function base64FromBytes(bytes: Uint8Array): string {
  // Chunked btoa — String.fromCharCode(...bytes) overflows the arg limit on
  // multi-MB PDFs.
  let bin = ''
  const CHUNK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  }
  return btoa(bin)
}

/**
 * True for a call that never reached the function — no connection, DNS, a
 * dropped request. supabase-js raises `FunctionsFetchError` for exactly that,
 * as opposed to `FunctionsHttpError` (the function answered with an error).
 * The offline signing path keys off it: a network failure queues the signed
 * copy; an answer from the server never does.
 */
function isNetworkError(error: unknown): boolean {
  const name = (error as { name?: string } | null)?.name
  return name === 'FunctionsFetchError' || name === 'TypeError'
}

export interface LoadSignRequestResult {
  ok: boolean
  /** The function could not be reached (offline). */
  network?: boolean
  error?: string
  code?: 'invalid_token' | 'expired' | 'already_signed' | 'deleted' | 'completed'
    | 'verification_required' | 'verification_expired' | 'no_recipient' | (string & {})
  docName?: string
  signedUrl?: string
  party?: { role: 'requester' | 'recipient'; status: 'pending' | 'signed' }
  alreadySigned?: boolean
}

/** Recipient: validate the token and get the document (name + signed URL).
 *  `session` is required when the request was minted with verification on —
 *  without it the server answers `verification_required`. */
export async function loadSignRequest(supabase: Supabase, token: string, session?: string): Promise<LoadSignRequestResult> {
  const { data, error } = await supabase.functions.invoke('pdf-sign-request', {
    body: { action: 'load', token, session, geo: await geoToken() },
  })
  if (error) {
    if (isNetworkError(error)) return { ok: false, network: true, error: error.message }
    // FunctionsHttpError carries the response — surface the body's message/code.
    const body = await parseFunctionError(error)
    return { ok: false, error: body.error ?? error.message, code: body.code }
  }
  return (data ?? { ok: false, error: getT()('lib.no_response') }) as LoadSignRequestResult
}

export interface SubmitSignedResult {
  ok: boolean
  /** The function could not be reached — the caller queues the copy. */
  network?: boolean
  error?: string
  code?: string
  notified?: boolean
  completed?: boolean
  status?: 'partially_signed' | 'completed'
  cert_id?: string
}

/** Recipient/party: file the signed PDF back, along with the structured
 *  annotation set so the server can classify what was added (signature vs
 *  other edits) into the provenance log. */
export async function submitSignedPdf(
  supabase: Supabase,
  token: string,
  bytes: Uint8Array,
  annotations: Array<{ type?: string; opacity?: number; pageIndex?: number }>,
  session?: string,
  baseSha256?: string | null,
): Promise<SubmitSignedResult> {
  // ⚠️ The session goes on the SUBMIT too, not just the load. The server
  // enforces it on both — guarding only the view would leave a forwarded link
  // able to sign the document without ever opening it.
  //
  // `baseSha256` is the hash of the version this signer opened. The server
  // refuses the copy (`stale_version`) if another party has signed since,
  // rather than let it replace — and erase — their signature.
  const { data, error } = await supabase.functions.invoke('pdf-sign-request', {
    body: {
      action: 'submit', token, pdfBase64: base64FromBytes(bytes), annotations, session,
      geo: await geoToken(),
      ...(baseSha256 ? { baseSha256 } : {}),
    },
  })
  if (error) {
    if (isNetworkError(error)) return { ok: false, network: true, error: error.message }
    const body = await parseFunctionError(error)
    return { ok: false, error: body.error ?? error.message, code: body.code }
  }
  return (data ?? { ok: false, error: getT()('lib.no_response') }) as SubmitSignedResult
}

export interface CertDownloadResult {
  ok: boolean
  error?: string
  code?: 'not_found' | 'deleted' | (string & {})
  docName?: string
  signedUrl?: string
}

/** Certificate page: get a signed URL for the final signed PDF (by cert_id). */
export async function certificateDownload(supabase: Supabase, certId: string): Promise<CertDownloadResult> {
  const { data, error } = await supabase.functions.invoke('pdf-sign-request', {
    body: { action: 'download', cert_id: certId },
  })
  if (error) {
    const body = await parseFunctionError(error)
    return { ok: false, error: body.error ?? error.message, code: body.code }
  }
  return (data ?? { ok: false, error: getT()('lib.no_response') }) as CertDownloadResult
}

export interface SendSignEmailResult {
  ok: boolean
  error?: string
  /** 'not_configured' ⇒ open a mailto: draft instead. */
  code?: 'not_configured' | 'email_unverified' | 'too_large' | (string & {})
}

/** Sender: email the request (PDF attached) to the recipient. */
export async function sendSignRequestEmail(
  supabase: Supabase,
  input: { to: string; link: string; docName: string; senderName?: string; bytes?: Uint8Array },
): Promise<SendSignEmailResult> {
  const { data, error } = await supabase.functions.invoke('send-sign-request', {
    body: {
      to: input.to,
      link: input.link,
      docName: input.docName,
      senderName: input.senderName,
      pdfBase64: input.bytes ? base64FromBytes(input.bytes) : undefined,
    },
  })
  if (error) {
    const body = await parseFunctionError(error)
    return { ok: false, error: body.error ?? error.message, code: body.code }
  }
  return (data ?? { ok: false, error: getT()('lib.no_response') }) as SendSignEmailResult
}

export interface RemindResult {
  ok: boolean
  error?: string
  /** 'too_soon' (with nextAt) · 'no_recipient' · 'completed' · 'expired' ·
   *  'rate_limited' · 'not_configured' */
  code?: string
  /** When the next reminder is allowed (ISO). */
  nextAt?: string
}

/** Sender: "Remind" — the server emails the stored recipient their link again,
 *  at most once a day per request, counted from the first email (platform
 *  0290, send-sign-request action 'remind'; Signatures has the same button).
 *  Only the request id is sent: the address and link come from the server. */
export async function remindSignRequest(supabase: Supabase, requestId: string): Promise<RemindResult> {
  const { data, error } = await supabase.functions.invoke('send-sign-request', {
    body: { action: 'remind', app: 'pdf', requestId },
  })
  if (error) {
    const body = await parseFunctionError(error)
    return { ok: false, error: body.error ?? error.message, code: body.code, nextAt: body.nextAt }
  }
  return (data ?? { ok: false, error: getT()('lib.no_response') }) as RemindResult
}

/** Prefilled mailto: draft — the fallback when the email function isn't
 *  deployed/configured. */
export function signRequestMailto(input: { to: string; docName: string; link: string }): string {
  const t = getT()
  const subject = t('lib.sign_mail_subject', { docName: input.docName })
  const body = t('lib.sign_mail_body', { docName: input.docName, link: input.link })
  return `mailto:${encodeURIComponent(input.to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}

async function parseFunctionError(error: unknown): Promise<{ error?: string; code?: string; nextAt?: string; retryAfter?: number; triesLeft?: number }> {
  // supabase-js throws FunctionsHttpError with `.context` = the Response.
  const ctx = (error as { context?: Response }).context
  if (ctx && typeof ctx.json === 'function') {
    try {
      const body = await ctx.json()
      if (body && typeof body === 'object') {
        const b = body as { error?: string; code?: string; nextAt?: string; retryAfter?: number; triesLeft?: number }
        return { error: b.error, code: b.code, nextAt: b.nextAt, retryAfter: b.retryAfter, triesLeft: b.triesLeft }
      }
    } catch {
      // fall through to the generic message
    }
  }
  return {}
}

// ── Verified access (migration 0131) ────────────────────────────────────────

export interface BeginSignRequestResult {
  ok: boolean
  /** The function could not be reached (offline). */
  network?: boolean
  error?: string
  code?: string
  docName?: string
  /** False for every request minted before 0131, and for any the sender left
   *  open — the caller then goes straight to `loadSignRequest`. */
  requireVerification?: boolean
  hasPin?: boolean
  /** e.g. `j••••@u•••••.co.uk`, or null if no address is on file. */
  maskedEmail?: string | null
  role?: 'requester' | 'recipient'
  alreadySigned?: boolean
  completed?: boolean
  /** The signer is signed in to a Universal ID whose confirmed email is the
   *  address this was sent to (the server checks the session; platform 0338).
   *  On a protected request `verifyUniversalId` then skips the emailed code. */
  universalIdMatch?: boolean
}

/** Recipient: what the holding page needs. Returns no document and no signed
 *  URL, and moves nothing — safe for a link scanner to hit. */
export async function beginSignRequest(supabase: Supabase, token: string): Promise<BeginSignRequestResult> {
  const { data, error } = await supabase.functions.invoke('pdf-sign-request', {
    body: { action: 'begin', token },
  })
  if (error) {
    if (isNetworkError(error)) return { ok: false, network: true, error: error.message }
    const body = await parseFunctionError(error)
    return { ok: false, error: body.error ?? error.message, code: body.code }
  }
  return (data ?? { ok: false, error: getT()('lib.no_response') }) as BeginSignRequestResult
}

export interface RequestAccessCodeResult {
  ok: boolean
  error?: string
  code?: 'email_mismatch' | 'too_soon' | 'too_many_sends' | 'not_configured' | 'no_recipient' | (string & {})
  maskedEmail?: string
  expiresInMinutes?: number
  retryAfter?: number
}

/**
 * Recipient: "this is my address, send me a code."
 *
 * ⚠️ The address is a CLAIM the server compares against the one the sender
 * stored; the code is emailed to the stored one either way. Nothing the caller
 * types can redirect it.
 */
export async function requestAccessCode(
  supabase: Supabase,
  token: string,
  email: string,
): Promise<RequestAccessCodeResult> {
  const { data, error } = await supabase.functions.invoke('pdf-sign-request', {
    body: { action: 'request_code', token, email },
  })
  if (error) {
    const body = await parseFunctionError(error)
    return { ok: false, error: body.error ?? error.message, code: body.code, retryAfter: body.retryAfter }
  }
  return (data ?? { ok: false, error: getT()('lib.no_response') }) as RequestAccessCodeResult
}

export interface VerifyAccessResult {
  ok: boolean
  error?: string
  code?: 'bad_credentials' | 'code_expired' | 'too_many_attempts' | 'no_code' | (string & {})
  /** Hand this to `loadSignRequest` and `submitSignedPdf`. */
  session?: string
  triesLeft?: number
  expiresInMinutes?: number
}

/** Recipient: the emailed code, plus the sender's PIN if there is one. */
export async function verifyAccess(
  supabase: Supabase,
  token: string,
  input: { code: string; pin?: string },
): Promise<VerifyAccessResult> {
  const { data, error } = await supabase.functions.invoke('pdf-sign-request', {
    body: { action: 'verify', token, code: input.code, pin: input.pin, geo: await geoToken() },
  })
  if (error) {
    const body = await parseFunctionError(error)
    return { ok: false, error: body.error ?? error.message, code: body.code, triesLeft: body.triesLeft }
  }
  return (data ?? { ok: false, error: getT()('lib.no_response') }) as VerifyAccessResult
}

export interface VerifyUniversalIdResult {
  ok: boolean
  /** The function could not be reached (offline). */
  network?: boolean
  error?: string
  /** 'universal_id_mismatch' ⇒ show the emailed-code page instead. */
  code?: 'universal_id_mismatch' | 'bad_credentials' | 'too_many_attempts' | 'expired' | 'completed' | 'already_signed' | (string & {})
  session?: string
  verifiedVia?: 'universal_id' | 'universal_id+pin'
  triesLeft?: number
}

/**
 * Recipient, signed in: "my Universal ID is the address this was sent to."
 *
 * Nothing is typed and no code is emailed. supabase-js sends the signed-in
 * session with the call and the SERVER decides (platform 0338): a real account
 * whose confirmed email equals the stored address gets the same session
 * `verifyAccess` would give. Anything else answers `universal_id_mismatch` and
 * the emailed code is the way in, exactly as before. The sender's PIN, if they
 * set one, is still asked for.
 */
export async function verifyUniversalId(
  supabase: Supabase,
  token: string,
  input: { pin?: string } = {},
): Promise<VerifyUniversalIdResult> {
  const { data, error } = await supabase.functions.invoke('pdf-sign-request', {
    body: { action: 'verify_universal_id', token, pin: input.pin, geo: await geoToken() },
  })
  if (error) {
    if (isNetworkError(error)) return { ok: false, network: true, error: error.message }
    const body = await parseFunctionError(error)
    return { ok: false, error: body.error ?? error.message, code: body.code, triesLeft: body.triesLeft }
  }
  return (data ?? { ok: false, error: getT()('lib.no_response') }) as VerifyUniversalIdResult
}

// ── Sender side: turning the protection on ──────────────────────────────────

/**
 * Sender: switch verification on for a freshly minted request, and store the
 * hash of the optional PIN.
 *
 * ⚠️ A separate UPDATE rather than part of the insert because
 * `createSignRequest` lives in `@unisim/sdk` and does not know about these
 * columns. The UPDATE only started working in migration 0131, which added the
 * member update policy that `pdf_sign_requests` never had — see the note there
 * about `updateSignRequestRecipient` having silently matched zero rows.
 *
 * The PIN itself is never sent anywhere: only its salt and hash leave the
 * browser. The sender is shown it once and has to pass it on themselves.
 */
export { generateAccessPin }

export async function applySignRequestProtection(
  supabase: Supabase,
  requestId: string,
  opts: { requireVerification: boolean; pin?: string | null },
): Promise<{ ok: boolean; error?: string }> {
  const patch: Record<string, unknown> = {
    require_verification: opts.requireVerification,
    has_access_pin: !!opts.pin,
    access_pin_hash: null,
    access_pin_salt: null,
  }
  if (opts.pin) {
    const salt = randomHex(16)
    patch.access_pin_salt = salt
    patch.access_pin_hash = await hashSecret(opts.pin, salt)
  }
  const { error } = await supabase.from('pdf_sign_requests').update(patch).eq('id', requestId)
  if (error) return { ok: false, error: error.message }
  return { ok: true }
}

/** The offline queue's sender (see `signQueue.ts`), bound to a client. */
export function queueSubmitter(supabase: Supabase) {
  return (
    item: { token: string; bytes: Uint8Array; annotations: Array<{ type?: string; opacity?: number; pageIndex?: number }>; baseSha256: string | null },
    session?: string,
  ) => submitSignedPdf(supabase, item.token, item.bytes, item.annotations, session, item.baseSha256)
}
