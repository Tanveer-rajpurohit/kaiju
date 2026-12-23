import { isTauri } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { Icon } from './icons'

/** Windows and Linux. macOS draws its own on the left. */
export function WindowButtons() {
  if (!isTauri()) return null
  const window = getCurrentWindow()
  return (
    <div className="window-buttons">
      <button aria-label="Minimise" onClick={() => void window.minimize()}><Icon name="minimise" /></button>
      <button aria-label="Maximise" onClick={() => void window.toggleMaximize()}><Icon name="maximise" /></button>
      <button aria-label="Close" className="close" onClick={() => void window.close()}><Icon name="close" /></button>
    </div>
  )
}
