import { expect, it, vi } from 'vitest'
import { createProgressiveHaptics, progressivePulse } from './haptics'

it('maps progress to longer and faster bounded pulses from 25%', () => {
 expect(progressivePulse(.249)).toBeNull()
 expect(progressivePulse(.25)).toEqual({duration:12,interval:240})
 expect(progressivePulse(.625)).toEqual({duration:22,interval:160})
 expect(progressivePulse(1)).toEqual({duration:32,interval:80})
 expect(progressivePulse(2)).toEqual(progressivePulse(1))
})
it('rate limits pulses and cancels only its own active pulse', () => {
 const buzz=vi.fn();const h=createProgressiveHaptics(buzz)
 h.update(.25,0);h.update(.25,10);expect(buzz.mock.calls).toEqual([[12]])
 h.update(1,80);expect(buzz.mock.calls).toEqual([[12],[32]])
 h.stop(90);h.stop(91);expect(buzz.mock.calls).toEqual([[12],[32],[0]])
 h.update(.25,100);expect(buzz.mock.calls).toEqual([[12],[32],[0]])
 h.stop(101);h.update(.25,160);h.stop(200);expect(buzz.mock.calls).toEqual([[12],[32],[0],[12]])
})
