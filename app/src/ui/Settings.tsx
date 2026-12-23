import { api } from '../api'
import { change, useSettings, type Settings as All } from '../settings'
import { ACCENTS, THEMES, type AccentName, type ThemeName } from '../themes'
import { Dialog } from './Dialog'
import { Icon } from './icons'

const isMac = navigator.platform.startsWith('Mac')
const MOD = isMac ? '⌘' : 'Ctrl '
const KEYS: [string, string][] = [
  ['Quick look', 'Space'], ['Search', `${MOD}F`], ['Go to a folder', `${MOD}L`], ['New tab', `${MOD}T`], ['Close tab', `${MOD}W`],
  ['Two panes', `${MOD}\\`], ['Show or hide details', `${MOD}I`], ['Show or hide hidden files', isMac ? '⇧⌘.' : 'Ctrl H'],
  ['Views', `${MOD}1 to 4`], ['New folder', isMac ? '⇧⌘N' : 'Ctrl Shift N'], ['Rename', isMac ? 'Return' : 'F2'], ['Undo', `${MOD}Z`],
]

function Choice<K extends keyof All>({ name, value, label, note }: { name: K; value: All[K]; label: string; note?: string }) {
  const settings = useSettings()
  return (
    <label className="choice">
      <input type="radio" name={name} checked={settings[name] === value} onChange={() => change({ [name]: value })} />
      <span>{label}{note && <small>{note}</small>}</span>
    </label>
  )
}

function Switch({ name, label, note }: { name: 'hidden' | 'foldersFirst' | 'folderSizes'; label: string; note?: string }) {
  const settings = useSettings()
  return (
    <label className="choice switch-row">
      <span>{label}{note && <small>{note}</small>}</span>
      <input type="checkbox" role="switch" checked={settings[name]} onChange={(event) => change({ [name]: event.target.checked })} />
    </label>
  )
}

export function Settings({ onClose }: { onClose: () => void }) {
  const settings = useSettings()
  const themes: [ThemeName | 'auto', string][] = [['auto', 'Match system'], ...Object.entries(THEMES).map(([key, theme]) => [key as ThemeName, theme.name] as [ThemeName, string])]
  return (
    <Dialog title="Settings" className="settings-dialog" onClose={onClose}>
      <button className="tool close" aria-label="Close settings" onClick={onClose}><Icon name="close" /></button>
      <div className="settings-body" tabIndex={-1}>
        <fieldset>
          <legend>Theme</legend>
          <div className="themes">
            {themes.map(([key, name]) => {
              const [left, right] = key === 'auto' ? [THEMES.snow, THEMES.graphite] : [THEMES[key], THEMES[key]]
              return (
                <label key={key} className="theme">
                  <input type="radio" name="theme" checked={settings.theme === key} onChange={() => change({ theme: key })} />
                  <svg viewBox="0 0 96 60" aria-hidden="true">
                    {[left, right].map((theme, at) => (
                      <svg key={at} x={at * 48} width="48" height="60" viewBox={`${at * 48} 0 48 60`}>
                        <rect width="96" height="60" fill={theme.desk} />
                        <rect x="26" y="12" width="70" height="60" rx="5" fill={theme.sheet} stroke={theme.line} />
                        <rect x="5" y="14" width="16" height="6" rx="3" fill={theme.chosen} />
                        <path d="M5 27h13M5 34h10M5 41h12" stroke={theme.muted} strokeWidth="2.5" strokeLinecap="round" opacity=".6" />
                        <rect x="32" y="20" width="58" height="8" rx="3" fill={theme.accent} />
                        <path d="M35 36h34M35 44h42M35 52h28" stroke={theme.ink} strokeWidth="2.5" strokeLinecap="round" opacity=".55" />
                      </svg>
                    ))}
                  </svg>
                  <span>{name}</span>
                </label>
              )
            })}
          </div>
        </fieldset>
        <fieldset>
          <legend>Highlight colour</legend>
          <div className="accents">
            <label><input type="radio" name="accent" checked={settings.accent === 'theme'} onChange={() => change({ accent: 'theme' })} /><span>From the theme</span></label>
            {(Object.keys(ACCENTS) as AccentName[]).map((name) => (
              <label key={name} className="swatch" title={name}>
                <input type="radio" name="accent" aria-label={name} checked={settings.accent === name} onChange={() => change({ accent: name })} style={{ background: ACCENTS[name].accent }} />
              </label>
            ))}
          </div>
        </fieldset>
        {api.hasIcons && (
          <fieldset>
            <legend>Document icons</legend>
            <Choice name="icons" value="kaiju" label="Mac style" note="Clean pages with a colour for each type" />
            <Choice name="icons" value="system" label="From Windows" note="The icons of the apps you have, such as Word" />
            <p className="quiet">Apps and shortcuts always show their own icon.</p>
          </fieldset>
        )}
        <fieldset>
          <legend>Files</legend>
          <Switch name="hidden" label="Show hidden files" />
          <Switch name="foldersFirst" label="Keep folders on top" />
          <Switch name="folderSizes" label="Show folder sizes in lists" note="Measures one folder at a time, so large ones take a moment" />
        </fieldset>
        <fieldset>
          <legend>Open Kaiju at</legend>
          <Choice name="start" value="home" label="Home page" />
          <Choice name="start" value="folder" label="My own folder" />
        </fieldset>
        <fieldset>
          <legend>Keys</legend>
          <dl className="keys">{KEYS.map(([what, keys]) => <div key={what}><dt>{what}</dt><dd><kbd>{keys}</kbd></dd></div>)}</dl>
        </fieldset>
      </div>
    </Dialog>
  )
}
