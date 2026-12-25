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
    new MutationObserver(() => {
      for (const el of document.querySelectorAll('[data-notice]')) {
        if (seen.has(el)) continue
        seen.add(el)
        console.log('[notice] ' + el.querySelector('p')?.textContent)
      }
    }).observe(document, { childList: true, subtree: true })
  }
  void page.addInitScript(start).catch(() => {})
  void page.evaluate(start).catch(() => {})
  return said
}
