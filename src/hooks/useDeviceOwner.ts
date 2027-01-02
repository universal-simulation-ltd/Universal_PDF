import { useEffect, useRef } from 'react'
import { useUniversal } from '@unisim/sdk'
import { setDeviceOwner } from '../lib/deviceOwner'

const LAST_KEY = 'unisim:last-account:pdf'

function last(): string | null {
  try { return localStorage.getItem(LAST_KEY) } catch { return null }
}
function remember(uid: string | null): void {
  try {
    if (uid) localStorage.setItem(LAST_KEY, uid)
    else localStorage.removeItem(LAST_KEY)
  } catch { /* storage off */ }
}

/**
 * Tells lib/deviceOwner.ts who is signed in. Used once, at the root.
 *
 * Offline with a sign-in that is due its refresh, the session reads as nobody
 * (or stays loading while the refresh is retried), so the last account seen
 * here stands in: a person on a train still has their own recent files. It is
 * forgotten the moment they sign out.
 */
export function useDeviceOwner(): void {
  const { session, loading, noAccounts } = useUniversal()
  const uid = session?.user && session.user.is_anonymous !== true ? session.user.id : null
  const seen = useRef(false)

  useEffect(() => {
    if (noAccounts) { setDeviceOwner(null); return }
    if (uid) {
      seen.current = true
      remember(uid)
      setDeviceOwner(uid)
      return
    }
    if (loading) {
      const timer = window.setTimeout(() => setDeviceOwner(last()), navigator.onLine ? 3000 : 0)
      return () => window.clearTimeout(timer)
    }
    if (!navigator.onLine && !seen.current) { setDeviceOwner(last()); return }
    remember(null)
    setDeviceOwner(null)
  }, [uid, loading, noAccounts])
}
