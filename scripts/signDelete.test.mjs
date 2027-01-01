// Who is offered Delete on a fully signed "Send to sign" request, and how the
// platform's refusal is recognised (src/lib/signDelete.ts; platform 0439).
//
//   npm run test:sign-delete
//
// The refusal sentences below are the platform's own, copied from
// universal-platform/supabase/migrations/0439_pdf_sign_followups.sql. The app
// never shows them: it only has to know them when the code did not come through.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  canDeleteFinishedSignRequest,
  deleteSignRequestRow,
  isFinishedSignRequest,
  isSignedDeleteRefusal,
} from '../src/lib/signDelete.ts'

const ME = 'user-me'
const ORG = 'org-1'
const COMPANY_SENTENCE =
  'This document is fully signed and is kept with its certificate. Only an owner or admin of the company can delete it early.'
const PERSONAL_SENTENCE =
  'This document is fully signed and is kept with its certificate. Only the person who sent it can delete it early.'

const viewer = (over = {}) => ({ userId: ME, activeOrgId: ORG, role: 'member', roleUnknown: false, ...over })
const companyRow = { org_id: ORG, created_by_id: ME }
const personalRow = { org_id: null, created_by_id: ME }

test('finished means completed, or the older word signed', () => {
  assert.equal(isFinishedSignRequest({ status: 'completed' }), true)
  assert.equal(isFinishedSignRequest({ status: 'signed' }), true)
  for (const status of ['pending', 'partially_signed', 'declined']) assert.equal(isFinishedSignRequest({ status }), false)
})

test('a company request: owner and admin yes, member no, even its sender', () => {
  assert.equal(canDeleteFinishedSignRequest(companyRow, viewer({ role: 'owner' })), true)
  assert.equal(canDeleteFinishedSignRequest(companyRow, viewer({ role: 'admin' })), true)
  assert.equal(canDeleteFinishedSignRequest(companyRow, viewer({ role: 'member' })), false)
  assert.equal(canDeleteFinishedSignRequest(companyRow, viewer({ role: null })), false)
})

test('nobody is offered Delete while the role is unknown', () => {
  assert.equal(canDeleteFinishedSignRequest(companyRow, viewer({ role: 'admin', roleUnknown: true })), false)
})

test('an admin of the active company is not offered Delete on another company’s request', () => {
  assert.equal(canDeleteFinishedSignRequest({ org_id: 'org-2', created_by_id: ME }, viewer({ role: 'admin' })), false)
})

test('a personal request: its sender only, whatever their company role', () => {
  assert.equal(canDeleteFinishedSignRequest(personalRow, viewer({ role: 'member' })), true)
  assert.equal(canDeleteFinishedSignRequest(personalRow, viewer({ role: null, activeOrgId: null, roleUnknown: true })), true)
  assert.equal(canDeleteFinishedSignRequest({ org_id: null, created_by_id: 'someone-else' }, viewer({ role: 'owner' })), false)
  assert.equal(canDeleteFinishedSignRequest(personalRow, viewer({ userId: null })), false)
})

test('the refusal is known by its code, and by its sentence when only that came through', () => {
  assert.equal(isSignedDeleteRefusal({ code: '42501', message: 'anything' }), true)
  assert.equal(isSignedDeleteRefusal({ message: COMPANY_SENTENCE }), true)
  assert.equal(isSignedDeleteRefusal(PERSONAL_SENTENCE), true)
  assert.equal(isSignedDeleteRefusal({ code: '23503', message: 'violates foreign key constraint' }), false)
  assert.equal(isSignedDeleteRefusal({ message: 'Failed to fetch' }), false)
  assert.equal(isSignedDeleteRefusal(null), false)
})

const client = (answer) => {
  const calls = []
  return {
    calls,
    from: (table) => ({
      delete: () => ({
        eq: async (column, value) => {
          calls.push([table, column, value])
          if (answer instanceof Error) throw answer
          return answer
        },
      }),
    }),
  }
}

test('the row delete: done, refused, failed another way, and a thrown network error', async () => {
  const ok = client({ error: null })
  assert.deepEqual(await deleteSignRequestRow(ok, 'r1'), { ok: true })
  assert.deepEqual(ok.calls, [['pdf_sign_requests', 'id', 'r1']])

  assert.deepEqual(await deleteSignRequestRow(client({ error: { code: '42501', message: COMPANY_SENTENCE } }), 'r1'), {
    ok: false,
    refused: true,
    error: COMPANY_SENTENCE,
  })
  assert.deepEqual(await deleteSignRequestRow(client({ error: { code: '57014', message: 'timeout' } }), 'r1'), {
    ok: false,
    refused: false,
    error: 'timeout',
  })
  assert.deepEqual(await deleteSignRequestRow(client(new Error('Failed to fetch')), 'r1'), {
    ok: false,
    refused: false,
    error: 'Failed to fetch',
  })
})
