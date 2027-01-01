// Deleting a "Send to sign" request, and who may delete a finished one.
//
// The platform (0439, the owner's decision of 2027-01-01) refuses a browser's
// delete of a fully signed request unless the caller is an owner or admin of
// its company or, for a request with no company, the person who sent it. The
// refusal is Postgres 42501 with an English sentence; the app says its own
// translated sentence instead and never prints the database's.
//
// No imports on purpose: scripts/signDelete.test.mjs runs this file as it is.

/** `completed`, or `signed` (the older word for the same thing). */
export function isFinishedSignRequest(r: { status: string }): boolean {
  return r.status === 'completed' || r.status === 'signed'
}

export interface FinishedDeleteViewer {
  userId: string | null
  activeOrgId: string | null
  /** The viewer's role in the ACTIVE company; null while unknown or with none. */
  role: string | null
  /** The role read is still out, or failed: nobody is shown Delete on a guess. */
  roleUnknown: boolean
}

/**
 * Is Delete offered on this finished request? A company's request: only to an
 * owner or admin of that company. A personal one (no company): only to the
 * person who sent it. The server decides for real; this only keeps the button
 * away from people it would refuse.
 */
export function canDeleteFinishedSignRequest(
  r: { org_id: string | null; created_by_id: string | null },
  viewer: FinishedDeleteViewer,
): boolean {
  if (!viewer.userId) return false
  if (!r.org_id) return r.created_by_id === viewer.userId
  if (viewer.roleUnknown || r.org_id !== viewer.activeOrgId) return false
  return viewer.role === 'owner' || viewer.role === 'admin'
}

/**
 * Did the platform refuse this delete because the document is fully signed?
 * By the code where there is one; by the sentence where only a message came
 * through (the SDK's `deleteSignRequest` keeps the message and drops the code).
 */
export function isSignedDeleteRefusal(error: { code?: string | null; message?: string | null } | string | null | undefined): boolean {
  if (!error) return false
  const code = typeof error === 'string' ? null : error.code
  if (code === '42501') return true
  const message = (typeof error === 'string' ? error : error.message) ?? ''
  return /fully signed|delete it early|\b42501\b/i.test(message)
}

type DeleteClient = {
  from: (table: string) => {
    delete: () => { eq: (column: string, value: string) => PromiseLike<{ error: { code?: string; message: string } | null }> }
  }
}

export type SignDeleteResult = { ok: true } | { ok: false; refused: boolean; error: string }

/**
 * Delete one request's row (every party link goes with it, and the database
 * queues its signed copies for the nightly clean-up). Asked of the table
 * directly, not through the SDK, so the refusal's code survives.
 */
export async function deleteSignRequestRow(supabase: DeleteClient, requestId: string): Promise<SignDeleteResult> {
  try {
    const { error } = await supabase.from('pdf_sign_requests').delete().eq('id', requestId)
    if (!error) return { ok: true }
    return { ok: false, refused: isSignedDeleteRefusal(error), error: error.message }
  } catch (e) {
    return { ok: false, refused: false, error: e instanceof Error ? e.message : String(e) }
  }
}
