import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { FitText } from './FitText'

it('falls back to breaking a long custom word when the minimum font size does not fit', async () => {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const descriptors = new Map<string, PropertyDescriptor | undefined>()
  const proto = HTMLElement.prototype
  // Happy DOM has no layout engine. Model a 200px box and a word wider
  // than it even at minimum font size; the real layout needs browser testing.
  const widths: Record<string, (element: HTMLElement) => number> = {
    clientWidth: () => 200,
    clientHeight: () => 100,
    scrollWidth: el => el.style.overflowWrap === 'anywhere' ? 200 : 500,
    scrollHeight: () => 80,
  }
  for (const [key, get] of Object.entries(widths)) {
    descriptors.set(key, Object.getOwnPropertyDescriptor(proto, key))
    Object.defineProperty(proto, key, { configurable: true, get() { return get(this) } })
  }
  const realComputed = window.getComputedStyle.bind(window)
  vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => {
    const style = realComputed(el, pseudo)
    if (el.classList.contains('fit')) {
      for (const name of ['paddingLeft', 'paddingRight', 'paddingTop', 'paddingBottom']) {
        Object.defineProperty(style, name, { configurable: true, value: '0px' })
      }
    }
    return style
  })
  ;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  try {
    await act(async () => root.render(<FitText text={'W'.repeat(200)} wrapLongWords />))
    const word = host.querySelector<HTMLElement>('.fit-text')!
    expect(word.style.overflowWrap).toBe('anywhere')
    expect(word.style.wordBreak).toBe('normal')
  } finally {
    await act(async () => root.unmount())
    host.remove()
    vi.restoreAllMocks()
    for (const [key, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(proto, key, descriptor)
      else Reflect.deleteProperty(proto, key)
    }
  }
})
