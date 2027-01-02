export function buzz(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern)
  } catch {
    // Not supported (iOS Safari) — sound and colour carry the feedback.
  }
}

/** Web Vibration API has timing, not amplitude control. */
export function progressivePulse(progress: number): { duration: number; interval: number } | null {
  if (!Number.isFinite(progress) || progress < .25) return null
  const t = (Math.min(progress, 1) - .25) / .75
  return { duration: Math.round(12 + 20 * t), interval: Math.round(240 - 160 * t) }
}

/** Sample-driven: a lost sensor cannot schedule further pulses. A bounded pulse
 * ends on its own; stop() never cancels a separate verdict/start/end signal. */
export function createProgressiveHaptics(vibrate: typeof buzz = buzz) {
  let lastStart = -Infinity
  let activeUntil = -Infinity
  let eligible = false
  function stop(at: number) {
    if (at < activeUntil) vibrate(0)
    activeUntil = -Infinity
    eligible = false
  }
  return {
    stop,
    update(progress: number, at: number) {
      const pulse = progressivePulse(progress)
      if (!pulse) { stop(at); return }
      // A brief retreat across 25% cannot bypass the minimum pulse interval.
      if (at - lastStart >= (eligible ? pulse.interval : 80)) {
        vibrate(pulse.duration)
        lastStart = at
        activeUntil = at + pulse.duration
      }
      eligible = true
    },
  }
}
