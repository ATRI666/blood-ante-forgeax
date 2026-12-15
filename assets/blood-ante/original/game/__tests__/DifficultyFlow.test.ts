import { expect, it, vi } from 'vitest'
import { GameEngine, createSeededRandom } from '../GameEngine'

// Drive the public interface, including real confirmation and repeated stand passes.
// Only the first six deals matter for these checks.
it.each([0,1,2])('AI action budget across deals, levelIndex=%i', async level => {
  vi.useFakeTimers()
  const coverage = { attempts: 0, deals: 0, trumps: 0, items: 0, saws: 0, transfers: 0, reloads: 0 }
  try {
    for (let seed=1;seed<=40;seed++) {
      const game = new GameEngine({rng:createSeededRandom(seed), thinkDelayMs:0, dealDelayMs:0})
      const trumps: number[] = [], items: number[] = [], saws: number[] = []
      const invalid: string[] = []
      game.subscribe((e,s) => {
        if (s.levelIndex !== level || s.round>6) return
        if (e.type==='roundStart') coverage.deals++
        if (e.type==='reload' && s.round) coverage.reloads++
        if (e.type==='shot' && e.chamber==='blank' && e.by!==e.target) coverage.transfers++
        if (e.type==='itemDrawn' && e.actor==='boss' && level===0 && e.item!=='magnifier') invalid.push(e.item)
        if (e.type==='trumpPlayed' && e.actor==='boss') {
          trumps.push(s.round)
          if (level===0 && !e.trump.startsWith('card')) invalid.push(e.trump)
        }
        if (e.type==='itemUsed' && e.actor==='boss') {
          items.push(s.round)
          if (e.item==='saw') saws.push(s.round)
        }
      })
      const opening = level===2 ? ['magnifier','saw'] as const : level===1 ? ['saw'] as const : []
      game.startAtLevel(level,[],0,opening)
      let done = false
      for (let step=0;step<140;step++) {
        await vi.advanceTimersByTimeAsync(1000)
        const s=game.getSnapshot()
        if (s.levelIndex!==level || s.round>6 || ['gameOver','levelClear','victory','supply','bossSupply'].includes(s.phase)) {
          done = true
          break
        }
        if (s.bossTrump) game.confirmBossTrump(s.bossTrump.id)
        else if (s.phase==='playerTurn' && !s.inputLocked) {
          if (s.player.hand.total < 15 && !s.player.stayed) game.hit()
          else game.stand()
        } else if (s.phase==='targeting' && s.pendingShot==='player') game.chooseTarget('boss')
      }
      game.destroy()
      expect(done, 'stalled seed '+seed).toBe(true)
      expect(invalid).toEqual([])
      const all = [...trumps,...items]
      if (level<2) {
        expect(all.includes(1)).toBe(false)
        expect(new Set(all).size).toBe(all.length)
        expect(items.length).toBeLessThanOrEqual(level+1)
        expect(saws.length).toBeLessThanOrEqual(level)
        expect(saws.every(n => n>=3 && !all.includes(n+1))).toBe(true)
        expect(trumps.every(n => !trumps.includes(n+1))).toBe(true)
        if (level===0) {
          expect(trumps.length).toBeLessThanOrEqual(1)
          expect(trumps.includes(2)).toBe(false)
        }
      } else {
        for (const list of [trumps,items]) {
          for (const n of list) expect(list.filter(x=>x===n).length).toBeLessThanOrEqual(n===1?1:2)
        }
      }
      coverage.attempts++
      coverage.trumps+=trumps.length
      coverage.items+=items.length
      coverage.saws+=saws.length
    }
    expect(coverage.trumps).toBeGreaterThan(0)
    expect(coverage.items).toBeGreaterThan(0)
    expect(coverage.transfers).toBeGreaterThan(0)
    expect(coverage.reloads).toBeGreaterThan(0)
    if (level) expect(coverage.saws).toBeGreaterThan(0)
    console.info('AI checks',level,JSON.stringify(coverage))
  } finally { vi.useRealTimers() }
}, 30000)
