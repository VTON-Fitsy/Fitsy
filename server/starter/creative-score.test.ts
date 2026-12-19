import { expect, it } from 'vitest'
import { mixKey, scoreCreativeMix } from './creative-score.js'

it('scores novelty against the same reference and penalizes repeated combinations', () => {
  const top = { id: 'white', category: 'top' } as const
  const bottom = { id: 'jeans', category: 'bottom' } as const
  const candidate = [{ ...top, id: 'black' }, bottom]
  const reference = [top, bottom]
  const first = scoreCreativeMix(90, candidate, reference, 'creative')
  const repeated = scoreCreativeMix(90, candidate, reference, 'creative', [mixKey(candidate)])
  expect(first).toEqual({ harmony: 90, novelty: 50, repetitionPenalty: 0, score: 70 })
  expect(repeated.score).toBe(64)
})
