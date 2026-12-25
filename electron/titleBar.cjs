// The window's own title bar takes the colour of the app's top bar, light and
// dark, and follows it when the theme changes or a document opens.
//
// The OS bar is hidden and the page draws a strip in its place
// (src/components/Header/DesktopTitleBar.tsx), which is what the window is
// dragged by. The buttons stay the system's own: the traffic lights on macOS,
// the overlay on Windows and Linux, tinted to match.
//
// The last colour is kept, so the next window opens in it instead of flashing
// white first.
const { app, BrowserWindow, ipcMain } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

const HEIGHT = process.platform === 'darwin' ? 28 : 32
const HEX = /^#[0-9a-f]{6}$/i
const fileFor = () => path.join(app.getPath('userData'), 'title-bar.json')

let last = null
function lastColour() {
  if (!last) {
    try {
      last = JSON.parse(fs.readFileSync(fileFor(), 'utf8')).color
    } catch {
      // A first run.
    }
    if (!HEX.test(last || '')) last = '#ffffff'
  }
  return last
}

/** White buttons on a dark bar, dark ones on a pale bar. */
function symbolFor(color) {
  const n = parseInt(color.slice(1), 16)
  const luma = 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)
  return luma > 140 ? '#0f172a' : '#ffffff'
}

const overlay = (color) => ({ color, symbolColor: symbolFor(color), height: HEIGHT })

/** For `new BrowserWindow`. */
function options() {
  const color = lastColour()
  return {
    titleBarStyle: 'hidden',
    backgroundColor: color,
    ...(process.platform === 'darwin' ? {} : { titleBarOverlay: overlay(color) }),
  }
}

/** Tell the page when its strip has to go: a full-screen window has no buttons. */
function watch(win) {
  const say = () => {
    if (!win.isDestroyed()) win.webContents.send('title-bar:full-screen', win.isFullScreen())
  }
  win.on('enter-full-screen', say)
  win.on('leave-full-screen', say)
}

function install() {
  ipcMain.on('title-bar:colour', (event, color) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win || !HEX.test(color)) return
    win.setBackgroundColor(color)
    if (process.platform !== 'darwin') win.setTitleBarOverlay(overlay(color))
    if (color === last) return
    last = color
    fs.writeFile(fileFor(), JSON.stringify({ color }), () => {})
  })
}

module.exports = { options, watch, install }
