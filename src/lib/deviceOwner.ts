// Who the work kept on this device belongs to.
//
// One browser can hold a personal and a work account (the SDK's account
// switch), or be used by several people. What an account makes here (recent
// files, saved signatures, signed copies waiting to go back) is stamped with
// that account and shown to it alone; it is kept for the others, never
// deleted, and is there again when they come back. Work made signed out has no
// stamp and is everybody's, and so is anything saved before stamps existed.
//
// `undefined` = not known yet: a page asks who is signed in after it has
// started. Until then only unstamped work is shown, and a save waits.

export type DeviceOwner = string | null | undefined

let owner: DeviceOwner
const listeners = new Set<() => void>()

export const deviceOwner = (): DeviceOwner => owner

export function setDeviceOwner(next: string | null): void {
  if (next === owner) return
  owner = next
  for (const l of [...listeners]) l()
}

export function onDeviceOwner(fn: () => void): () => void {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

/** Resolves once it is known who is signed in (null = nobody). */
export function deviceOwnerKnown(): Promise<string | null> {
  if (owner !== undefined) return Promise.resolve(owner)
  return new Promise((resolve) => {
    const off = onDeviceOwner(() => { off(); resolve(owner ?? null) })
  })
}

/** Whether something with this stamp is shown to whoever is here now. */
export const isOurs = (stamp: string | null | undefined): boolean => !stamp || stamp === owner
