import type { BossPersonality, ItemId, TrumpId } from './GameEngine.ts'

// Lifetime = one floor attempt. Only a fresh deal replenishes per-round allowances.
export class BossLimits {
  private round = 0
  private lastTrump = -10
  private lastSaw = -10
  private trumps = 0
  private items = 0
  private totalItems = 0
  constructor(readonly floor: number) {}

  newRound(round: number) {
    this.round = round
    this.trumps = this.items = 0
  }

  canPlay(id: TrumpId): boolean {
    if (!this.round) return false
    if (this.floor === 0) {
      return this.round >= 3 && !this.items && this.lastTrump < 0 && id.startsWith('card')
    }
    if (this.floor === 1) {
      return this.round >= 2 && !this.items && this.round > this.lastTrump + 1 &&
        this.round > this.lastSaw + 1 && (id.startsWith('card') || id === 'return' || id === 'exchange')
    }
    return this.trumps < (this.round === 1 ? 1 : 2)
  }

  playTrump() {
    this.trumps++
    this.lastTrump = this.round
  }

  private allowedItem(id: ItemId) {
    if (this.floor === 0) return id === 'magnifier' && this.totalItems < 1
    if (this.floor === 1) return this.totalItems < 2 && (id === 'magnifier' || id === 'sedative' ||
      id === 'aegis' || (id === 'saw' && this.lastSaw < 0))
    return true
  }

  canReceive(id: ItemId, held: readonly ItemId[]) {
    return this.allowedItem(id) && !(this.floor < 2 && (id === 'saw' || this.floor === 0) && held.includes(id))
  }

  canUse(id: ItemId): boolean {
    if (!this.round || !this.allowedItem(id)) return false
    if (this.floor >= 2) return this.items < (this.round === 1 ? 1 : 2)
    return this.round >= 2 && !this.trumps && !this.items && this.round > this.lastSaw + 1 &&
      (id !== 'saw' || this.round >= 3)
  }

  useItem(id: ItemId) {
    this.items++
    this.totalItems++
    if (id === 'saw') this.lastSaw = this.round
  }
}

const sum = (cards: readonly number[]) => cards.reduce((s,n) => s+n, 0)
const ranks = Array.from({length: 11}, (_,i) => i+1)

// Each candidate hole rank is excluded from that world's possible next draws.
// A stand is soft evidence, never proof of a high hand. No hidden game state enters here.
export function readTable(mine: readonly number[], visible: readonly (number|null)[],
  stayed: boolean, goal: number, holeIndex = 1) {
  const face = visible.filter((r): r is number => r !== null)
  const unknown = ranks.filter(r => !mine.includes(r) && !face.includes(r))
  const open = sum(face)
  const candidates = visible.includes(null) && unknown.length ? unknown : [0]
  const worlds = candidates.map(hole => {
    const foe = open + hole
    const weight = !stayed ? 1 : foe > goal ? 0.65 : foe >= goal-4 ? 3 : foe >= goal-7 ? 1 : 0.35
    return { foe, weight, draws: unknown.filter(n => n !== hole) }
  })
  const weight = sum(worlds.map(w => w.weight))
  return { mine: sum(mine), ownLast: mine.filter((_,i) => i !== holeIndex).at(-1),
    foeLast: face.at(-1), stayed, goal, open, worlds, weight, unknown }
}

type Table = ReturnType<typeof readTable>
type World = Table['worlds'][number]
const average = (t: Table, score: (w: World) => number) =>
  t.worlds.reduce((s,w) => s + w.weight * score(w), 0) / t.weight

// Ties are preferable to losses. When both bust, the lower total wins.
export function outcome(mine: number, foe: number, goal: number): number {
  if (mine === foe) return 0.5
  if (mine > goal) return foe > mine ? 1 : 0
  return foe > goal || mine > foe ? 1 : 0
}

export function shouldHit(t: Table, personality: BossPersonality, standAt: number) {
  if (t.mine >= t.goal || !t.worlds[0]?.draws.length) return false
  if (personality === 'cautious') return t.mine < standAt
  if (personality === 'gambler') {
    const chase = t.stayed && t.open >= t.goal - 10 ? 1 : 0
    return t.mine < Math.min(t.goal, Math.max(standAt + chase, t.open+1))
  }
  // Estimate the opponent's response if a draw reopens play. The decision to
  // continue is made over the whole distribution, never per actual hole card.
  const value = (mine: number, w: World, drawn?: number) => {
    const now = outcome(mine, w.foe, t.goal)
    if (mine > t.goal || w.foe >= t.goal - 5 || (!drawn && t.stayed)) return now
    const replies = w.draws.filter(n => n !== drawn)
    if (!replies.length) return now
    const after = sum(replies.map(n => outcome(mine, w.foe+n, t.goal))) / replies.length
    return Math.min(now, after)
  }
  const stand = average(t,w => value(t.mine,w))
  const hit = average(t,w => sum(w.draws.map(n => value(t.mine+n,w,n))) / w.draws.length)
  if (Math.abs(hit-stand) < 0.015) return t.mine < standAt
  return hit > stand
}

export function chooseTrump(t: Table, held: readonly TrumpId[], limits: BossLimits, enemyBet: boolean): number | null {
  const { mine, goal, ownLast, foeLast } = t
  const allowed = (id: TrumpId) => limits.canPlay(id) && held.includes(id)
  if (mine > goal && ownLast && mine-ownLast <= goal && allowed('return')) return held.indexOf('return')
  const baseline = average(t,w => outcome(mine,w.foe,goal))
  let best = 0.025
  let pick: number | null = null
  for (const [index,id] of held.entries()) {
    if (!limits.canPlay(id)) continue
    let gain = 0
    if (id.startsWith('card')) {
      const n = Number(id.slice(4))
      if (mine+n > goal || !t.unknown.includes(n)) continue
      // A requested number can be under the other player's face-down card.
      gain = average(t,w => w.draws.includes(n)
        ? outcome(mine+n,w.foe,goal) - outcome(mine,w.foe,goal) + n*0.018 + (mine+n === goal ? 0.12 : 0)
        : 0)
    } else if (id === 'exchange' && ownLast && foeLast) {
      const delta = foeLast - ownLast
      gain = average(t,w => outcome(mine+delta,w.foe-delta,goal)) - baseline
    } else if (id === 'destroy' && enemyBet && goal !== 21) {
      gain = average(t,w => outcome(mine,w.foe,21)) - baseline
    } else if (id === 'go24' || id === 'go27') {
      const next = id === 'go24' ? 24 : 27
      if (goal !== next && mine <= next) gain = average(t,w => outcome(mine,w.foe,next)) - baseline
    } else if (id === 'love' && t.worlds[0]?.draws.length) {
      gain = average(t,w => {
        const safe = w.draws.filter(n => w.foe+n <= goal)
        const extra = safe.length ? Math.max(...safe) : Math.min(...w.draws)
        return outcome(mine,w.foe+extra,goal)
      }) - baseline
    } else if (id === 'happiness' && held.length === 1) {
      gain = 0.04
    }
    if (gain > best) { best = gain; pick = index }
  }
  return pick
}
