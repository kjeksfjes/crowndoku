import { describe, expect, it } from 'vitest'
import { ENDLESS_TIERS, unlockLevel, unlockedTiers } from './endless'

describe('endless', () => {
  it('unlocks each tier by solving its first level, not before', () => {
    for (const tier of ENDLESS_TIERS) {
      const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1)
      expect(unlockedTiers(upTo(unlockLevel(tier) - 1))).not.toContain(tier)
      expect(unlockedTiers(upTo(unlockLevel(tier)))).toContain(tier)
    }
  })
})
