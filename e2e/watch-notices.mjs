// The app's own messages (lib/notice → components/Prompts/WebPrompts.tsx) as a
// list, in the order they came up. They replaced the browser's alert(), so a
// spec that means "nothing went wrong" asks this as well as page.on('dialog').
//
//   const said = watchNotices(page)     // a page already open is fine
//   … ; said.length === 0
export function watchNotices(page) {
  const said = []
  page.on('console', (m) => {
    if (m.text().startsWith('[notice] ')) said.push(m.text().slice(9))
  })
  const start = () => {
    if (window.__noticesWatched) return
    window.__noticesWatched = true
    const seen = new WeakSet()
    const look = () => {
      for (const el of document.querySelectorAll('[data-notice]')) {
        if (seen.has(el)) continue
        seen.add(el)
        console.log('[notice] ' + el.querySelector('p')?.textContent)
      }
    }
    new MutationObserver(look).observe(document, { childList: true, subtree: true })
    look()
  }
  void page.addInitScript(start).catch(() => {})
  // A desktop window is handed over before it has loaded the app, so this
  // starts again on every page it loads.
  const begin = () => void page.evaluate(start).catch(() => {})
  page.on('domcontentloaded', begin)
  begin()
  return said
}
