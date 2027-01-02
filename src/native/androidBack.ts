// Android's back gesture / button, in the phone app.
//
// With no listener @capacitor/app walks the WebView's history, past a menu or
// dialog that has no entry there, and does nothing once the history runs out.
// Here Back closes one of those first (the navbar's menus, the SDK's dialogs
// and our own, which say so with `useBackCloses`), then takes one entry
// (the open document, a page and a sheet are one each), and with none left the app
// goes to the background.

import { closeTopOverlay } from '@unisim/sdk'

export function installAndroidBack(): void {
  // Read off `window`, as lib/nativeOpen.ts does: importing @capacitor/core here
  // would put it in the website's first load.
  const cap = (window as unknown as { Capacitor?: { getPlatform?: () => string } }).Capacitor
  if (cap?.getPlatform?.() !== 'android') return
  void import('@capacitor/app').then(({ App }) =>
    App.addListener('backButton', ({ canGoBack }) => {
      if (closeTopOverlay()) return
      if (canGoBack) window.history.back()
      else void App.minimizeApp()
    }),
  )
}
