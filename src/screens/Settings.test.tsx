import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Settings } from './Settings'
import { store, DEFAULT_SETTINGS } from '../store/storage'

let host: HTMLDivElement, root: Root
const originalVibrate = Object.getOwnPropertyDescriptor(navigator, 'vibrate')
function setVibrate(value: unknown) {
  Object.defineProperty(navigator, 'vibrate', { configurable: true, value })
}
function button(label: string) {
  const b = [...host.querySelectorAll('button')].find(x => x.textContent?.trim() === label)
  if (!b) throw new Error('Missing button: ' + label)
  return b
}
async function render() { await act(async () => root.render(<Settings onBack={() => {}} />)) }
beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  store.updateSettings(DEFAULT_SETTINGS)
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  if (originalVibrate) Object.defineProperty(navigator, 'vibrate', originalVibrate)
  else Reflect.deleteProperty(navigator, 'vibrate')
  store.updateSettings(DEFAULT_SETTINGS)
})
it('requests a 500 ms diagnostic pulse without changing saved preferences and does not claim physical success', async () => {
  const vibrate = vi.fn(() => true)
  setVibrate(vibrate)
  store.updateSettings({ vibration: false, progressiveTiltHaptics: false })
  await render()
  await act(async () => button('Test vibration').click())
  expect(vibrate).toHaveBeenLastCalledWith(500)
  expect(host.querySelector('[role="status"]')?.textContent).toContain('API returned true')
  expect(host.querySelector('[role="status"]')?.textContent).toContain('does not confirm')
  expect(store.get().settings).toMatchObject({ vibration: false, progressiveTiltHaptics: false })
})
it('requests the short progressive timing sample', async () => {
  const vibrate = vi.fn(() => true)
  setVibrate(vibrate)
  await render()
  await act(async () => button('Test pulses').click())
  expect(vibrate).toHaveBeenLastCalledWith([12,228,22,138,32])
})
it.each([undefined, () => false, () => { throw new Error('blocked') }])('reports unavailable or rejected vibration without throwing (%#)', async value => {
  setVibrate(value)
  await render()
  await act(async () => button('Test vibration').click())
  expect(host.querySelector('[role="status"]')?.textContent).toMatch(/unavailable|returned false|threw/)
})
