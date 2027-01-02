import type { Annotation } from '../types/annotations'
import type { FormFieldValue } from '../stores/formStore'
import { deviceOwner, deviceOwnerKnown, isOurs } from './deviceOwner'

const DB_NAME = 'universal-pdf'
const STORE = 'recents'
const VERSION = 1
const MAX_RECENTS = 8
const SLUG_LEN = 8
const SLUG_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'

// The editing state persisted alongside a recent PDF so reopening it (from the
// recents list or a page refresh) restores the user's work — including
// signature-request boxes — editable and signable.
export interface RecentEdits {
  annotations?: Annotation[]
  formValues?: FormFieldValue[]
}

export interface RecentFile extends RecentEdits {
  id: string
  name: string
  size: number
  lastOpened: number
  bytes: ArrayBuffer
  // The file as it was when it was first opened here, kept beside `bytes`
  // (which page changes, merges and the like rewrite) for "Revert to
  // original" (James, 2026-10-22). Absent on entries saved before then until
  // they are next opened, when the stored bytes become their original.
  original?: ArrayBuffer
  slug?: string
  // The account that made it (lib/deviceOwner.ts). Absent = made signed out,
  // or before this was kept: shown to everybody.
  owner?: string
}

// The entry for a file name, as the person here now sees it: their own first,
// then an unstamped one. Never another account's.
function findByName(all: RecentFile[], name: string): RecentFile | undefined {
  const ours = all.filter((f) => f.name === name && isOurs(f.owner))
  return ours.find((f) => f.owner) ?? ours[0]
}

function sameBytes(a: ArrayBuffer, b: ArrayBuffer): boolean {
  if (a.byteLength !== b.byteLength) return false
  const x = new Uint8Array(a)
  const y = new Uint8Array(b)
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false
  return true
}

const editsText = (e: RecentEdits) => JSON.stringify([e.annotations ?? [], e.formValues ?? []])

// Which account each file open in this page belongs to, by name. After a
// sign-out the document can still be on screen: what is done to it then must
// not be filed as the next person's, or as everybody's.
const openedBy = new Map<string, string | null>()
function leftByAnother(name: string): boolean {
  const by = openedBy.get(name)
  return !!by && by !== deviceOwner()
}

export interface RecentMeta {
  id: string
  name: string
  size: number
  lastOpened: number
  slug?: string
}

export function generateSlug(): string {
  const bytes = new Uint8Array(SLUG_LEN)
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < SLUG_LEN; i++) bytes[i] = Math.floor(Math.random() * 256)
  }
  let out = ''
  for (let i = 0; i < SLUG_LEN; i++) {
    out += SLUG_ALPHABET[bytes[i] % SLUG_ALPHABET.length]
  }
  return out
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(new Error('IndexedDB blocked'))
  })
}

export async function listRecents(): Promise<RecentMeta[]> {
  try {
    const db = await openDB()
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly')
      const req = tx.objectStore(STORE).getAll()
      req.onsuccess = () => {
        const all = req.result as RecentFile[]
        const metas = all
          .filter((f) => isOurs(f.owner))
          .map((f) => ({ id: f.id, name: f.name, size: f.size, lastOpened: f.lastOpened, slug: f.slug }))
          .sort((a, b) => b.lastOpened - a.lastOpened)
        resolve(metas)
      }
      req.onerror = () => reject(req.error)
    })
  } catch (e) {
    console.warn('recents.listRecents failed:', e)
    return []
  }
}

export async function getRecentBySlug(
  slug: string
): Promise<{ meta: RecentMeta; bytes: ArrayBuffer; edits: RecentEdits } | null> {
  try {
    // The address survives an account switch's reload, so who is here now must
    // be known before the document behind it is opened.
    await deviceOwnerKnown()
    const db = await openDB()
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly')
      const req = tx.objectStore(STORE).getAll()
      req.onsuccess = () => {
        const match = (req.result as RecentFile[]).find((f) => f.slug === slug && isOurs(f.owner))
        if (!match) return resolve(null)
        resolve({
          meta: { id: match.id, name: match.name, size: match.size, lastOpened: match.lastOpened, slug: match.slug },
          bytes: match.bytes,
          edits: { annotations: match.annotations, formValues: match.formValues }
        })
      }
      req.onerror = () => reject(req.error)
    })
  } catch (e) {
    console.warn('recents.getRecentBySlug failed:', e)
    return null
  }
}

// Read a recent's stored edits (annotations + form values) by its id. Returns
// an empty object when the entry has none.
export async function getRecentEdits(id: string): Promise<RecentEdits> {
  try {
    const db = await openDB()
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly')
      const req = tx.objectStore(STORE).get(id)
      req.onsuccess = () => {
        const found = req.result as RecentFile | undefined
        const entry = found && isOurs(found.owner) ? found : undefined
        resolve({ annotations: entry?.annotations, formValues: entry?.formValues })
      }
      req.onerror = () => reject(req.error)
    })
  } catch (e) {
    console.warn('recents.getRecentEdits failed:', e)
    return {}
  }
}

// Persist the user's live edits onto the recent entry for `name` (the same key
// saveRecent dedupes by). Called on a debounce as the document is edited, so
// closing and reopening the file restores the work.
export async function updateRecentEdits(
  name: string,
  edits: RecentEdits
): Promise<void> {
  if (!name || leftByAnother(name)) return
  try {
    const me = await deviceOwnerKnown()
    const db = await openDB()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      const store = tx.objectStore(STORE)
      const allReq = store.getAll()
      allReq.onsuccess = () => {
        const all = allReq.result as RecentFile[]
        const entry = findByName(all, name)
        // Only update an existing entry — saveRecent creates the row on open,
        // so there is always one to attach edits to for the open document.
        if (entry) {
          // Work done on an unstamped file by somebody signed in is theirs.
          const owner = entry.owner ?? (me && editsText(entry) !== editsText(edits) ? me : undefined)
          store.put({ ...entry, annotations: edits.annotations, formValues: edits.formValues, ...(owner ? { owner } : {}) })
        }
      }
      allReq.onerror = () => reject(allReq.error)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch (e) {
    console.warn('recents.updateRecentEdits failed:', e)
  }
}

/** `opened`: this is the file being opened, not a change to the one on screen. */
export async function saveRecent(name: string, bytes: ArrayBuffer, opened = false): Promise<string | null> {
  if (!opened && leftByAnother(name)) return null
  try {
    const me = await deviceOwnerKnown()
    openedBy.set(name, me)
    const db = await openDB()
    let slug: string | null = null
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      const store = tx.objectStore(STORE)
      const allReq = store.getAll()
      allReq.onsuccess = () => {
        const all = allReq.result as RecentFile[]
        const existing = findByName(all, name)
        let entrySlug = existing?.slug
        if (!entrySlug) {
          // Avoid (extremely unlikely) collisions with other recents
          do {
            entrySlug = generateSlug()
          } while (all.some((f) => f.slug === entrySlug))
        }
        slug = entrySlug
        const entry: RecentFile = {
          id: existing?.id ?? crypto.randomUUID(),
          name,
          size: bytes.byteLength,
          lastOpened: Date.now(),
          bytes,
          original: existing ? (existing.original ?? existing.bytes) : bytes,
          slug: entrySlug,
          // Preserve any edits already stored for this file — saveRecent is
          // called on every open (including reopens), and must not wipe the
          // annotations that updateRecentEdits has persisted.
          annotations: existing?.annotations,
          formValues: existing?.formValues
        }
        // Opening an unstamped file leaves it everybody's; changing it, or
        // opening another file by that name, makes it this account's.
        const owner = existing?.owner ?? (me && !(existing && sameBytes(existing.bytes, bytes)) ? me : undefined)
        if (owner) entry.owner = owner
        store.put(entry)
        // Evict oldest if over the cap. Another account's entries are not
        // counted and never go.
        const merged = [...all.filter((f) => f.id !== entry.id && isOurs(f.owner)), entry].sort(
          (a, b) => b.lastOpened - a.lastOpened
        )
        merged.slice(MAX_RECENTS).forEach((f) => store.delete(f.id))
      }
      allReq.onerror = () => reject(allReq.error)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    return slug
  } catch (e) {
    console.warn('recents.saveRecent failed:', e)
    return null
  }
}

/** The file as first opened (see `RecentFile.original`), by its name. */
export async function getRecentOriginal(name: string): Promise<ArrayBuffer | null> {
  try {
    const db = await openDB()
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly')
      const req = tx.objectStore(STORE).getAll()
      req.onsuccess = () => {
        const entry = findByName(req.result as RecentFile[], name)
        resolve(entry ? (entry.original ?? entry.bytes) : null)
      }
      req.onerror = () => reject(req.error)
    })
  } catch (e) {
    console.warn('recents.getRecentOriginal failed:', e)
    return null
  }
}

export async function getRecent(id: string): Promise<ArrayBuffer | null> {
  try {
    const db = await openDB()
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly')
      const req = tx.objectStore(STORE).get(id)
      req.onsuccess = () => {
        const entry = req.result as RecentFile | undefined
        resolve(entry && isOurs(entry.owner) ? entry.bytes : null)
      }
      req.onerror = () => reject(req.error)
    })
  } catch (e) {
    console.warn('recents.getRecent failed:', e)
    return null
  }
}

export async function renameRecent(oldName: string, newName: string): Promise<void> {
  if (!oldName || !newName || oldName === newName || leftByAnother(oldName)) return
  openedBy.set(newName, openedBy.get(oldName) ?? null)
  try {
    const db = await openDB()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      const store = tx.objectStore(STORE)
      const allReq = store.getAll()
      allReq.onsuccess = () => {
        const all = allReq.result as RecentFile[]
        const entry = findByName(all, oldName)
        if (entry) {
          store.put({ ...entry, name: newName })
        }
      }
      allReq.onerror = () => reject(allReq.error)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch (e) {
    console.warn('recents.renameRecent failed:', e)
  }
}

export async function deleteRecent(id: string): Promise<void> {
  try {
    const db = await openDB()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).delete(id)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch (e) {
    console.warn('recents.deleteRecent failed:', e)
  }
}
