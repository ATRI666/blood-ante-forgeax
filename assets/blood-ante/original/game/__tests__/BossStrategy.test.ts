import { afterEach, describe, expect, it, vi } from 'vitest'
import { BossLimits, chooseTrump, readTable, shouldHit } from '../BossStrategy'
import { createSeededRandom, evaluateHand, GameEngine, ITEM_IDS, LEVELS, TRUMP_IDS, type Card } from '../GameEngine'
import { checkpointKey, readCheckpoint, writeCheckpoint } from '../../../checkpoint'

const card = (rank: number): Card => ({rank: rank as Card['rank'], suit:'club', id:String(rank)})
function setup(levelIndex: number) {
  vi.useFakeTimers()
  const engine = new GameEngine({rng:createSeededRandom(17), thinkDelayMs:0, dealDelayMs:0})
  engine.startAtLevel(levelIndex)
  const p = engine as unknown as Record<string,any>
  return {engine,p}
}
afterEach(() => vi.useRealTimers())

describe('分层行动额度', () => {
  it('首层重装、满点、平局共用同一个过滤池，只有一次放大镜，不影响玩家', () => {
    const {p,engine} = setup(0)
    expect(p.availableTypes(p.player)).toEqual(['magnifier','sedative','saw'])
    expect(p.giveSupply(p.boss,4)).toEqual(['magnifier'])
    expect(p.giveOne(p.boss)).toBeNull()
    p.limits.newRound(1)
    expect(p.chooseBossItem()).toBeNull()
    p.limits.newRound(2)
    p.boss.items.push('saw')
    expect(p.applyItem(p.boss,'saw')).toBe(false)
    expect(p.applyItem(p.boss,'magnifier')).toBe(true)
    expect(p.giveOne(p.boss)).toBeNull()
    p.limits.newRound(3)
    expect(p.chooseBossItem()).toBeNull()
    engine.destroy()
  })

  it('首层前两手没有王牌，出牌后重复停牌、换手和下一手都不恢复额度', async () => {
    const {p,engine} = setup(0)
    await vi.advanceTimersByTimeAsync(3500)
    p.boss.hand = evaluateHand([card(7),card(8)])
    p.player.hand = {...evaluateHand([card(10),card(3)]),visible:[card(10),null]}
    p.boss.trumps = ['card2','card4','exchange']
    for (const n of [1,2]) {
      p.limits.newRound(n)
      expect(p.chooseBossTrump()).toBeNull()
    }
    p.limits.newRound(3)
    expect(p.chooseBossTrump()).toBe(1)
    expect(p.useTrumpInternal(p.boss,1)).toBe(true)
    p.resetStandConfirmation()
    expect(p.chooseBossTrump()).toBeNull()
    expect(p.limits.canUse('magnifier')).toBe(false)
    p.limits.newRound(4)
    expect(p.chooseBossTrump()).toBeNull()
    engine.destroy()
  })

  it('第二层首手保护、隔手出牌、锯子冷却、两件上限', () => {
    const l = new BossLimits(1)
    l.newRound(1)
    expect(TRUMP_IDS.some(id => l.canPlay(id))).toBe(false)
    expect(ITEM_IDS.some(id => l.canUse(id))).toBe(false)
    l.newRound(2)
    expect(l.canUse('saw')).toBe(false)
    expect(TRUMP_IDS.filter(id=>l.canPlay(id))).toEqual(['return','exchange','card2','card3','card4','card5','card6','card7'])
    l.playTrump()
    expect(l.canUse('magnifier')).toBe(false)
    l.newRound(3)
    expect(l.canPlay('return')).toBe(false)
    expect(l.canUse('saw')).toBe(true)
    l.useItem('saw')
    expect(l.canUse('magnifier')).toBe(false)
    l.newRound(4)
    expect(l.canPlay('card3')).toBe(false)
    expect(l.canUse('sedative')).toBe(false)
    l.newRound(5)
    expect(l.canPlay('exchange')).toBe(true)
    expect(l.canUse('saw')).toBe(false)
    expect(l.canUse('sedative')).toBe(true)
    l.useItem('sedative')
    expect(l.canPlay('exchange')).toBe(false)
    l.newRound(6)
    expect(ITEM_IDS.some(id=>l.canUse(id))).toBe(false)
    expect(l.canPlay('exchange')).toBe(true)
  })

  it('第三层首手各一次，此后各两次，失败的道具不扣额度', () => {
    const {p,engine} = setup(2)
    expect(p.boss.hp).toBe(5)
    p.boss.items = ['sedative']
    for (const n of [1,2,3]) {
      p.limits.newRound(n)
      expect(p.applyItem(p.boss,'sedative')).toBe(false)
      for (let i=0;i<Math.min(n,2);i++) {
        expect(p.limits.canPlay('exchange')).toBe(true)
        expect(p.limits.canUse('gloves')).toBe(true)
        p.limits.playTrump()
        p.limits.useItem('gloves')
      }
      expect(p.limits.canPlay('exchange')).toBe(false)
      expect(p.limits.canUse('hammer')).toBe(false)
    }
    engine.destroy()
  })
})

describe('只按可见信息决策', () => {
  it.each([0,1,2])('第 %i 层索引，暗牌依次替换成所有剩余数字，决策一致', async level => {
    const {engine,p} = setup(level)
    await vi.advanceTimersByTimeAsync(3500)
    p.boss.hand = evaluateHand([card(7),card(9)])
    p.player.stayed = true
    p.limits.newRound(3)
    const decisions = new Set<string>()
    const candidates = [1,2,3,4,5,6,8,11]
    for (const hole of candidates) {
      p.player.hand = evaluateHand([card(10),card(hole)])
      p.preserveHoleCard(p.player)
      p.deck = candidates.filter(n=>n!==hole).reverse().map(card)
      const table = p.tableRead()
      const choice = TRUMP_IDS.map(id=>{p.boss.trumps=[id];return p.chooseBossTrump()})
      decisions.add(JSON.stringify([table,choice,shouldHit(table,LEVELS[level]!.personality,15+2*level)]))
    }
    expect(decisions.size).toBe(1)
    engine.destroy()
  })

  it('退掉首张明牌后不翻暗牌，后续新牌仍是明牌', async () => {
    const {engine,p} = setup(2)
    await vi.advanceTimersByTimeAsync(3500)
    p.player.trumps = ['return']
    expect(engine.useTrump(0)).toBe(true)
    expect(p.player.hand.visible).toEqual([null])
    const next = p.deck.pop()
    p.appendCard(p.player,next)
    expect(p.player.hand.visible).toEqual([null,next])
    expect(p.tableRead().open).toBe(next.rank)
    engine.destroy()
  })

  it('执刑者对相同的己方 16 点，面对低明牌停牌选择保分，面对高明牌选择追点', () => {
    expect(shouldHit(readTable([7,9],[1,null],true,21),'executioner',19)).toBe(false)
    expect(shouldHit(readTable([7,9],[10,null,6],true,21),'executioner',19)).toBe(true)
    const l = new BossLimits(2)
    l.newRound(2)
    const t = readTable([7,9],[10,null],true,21)
    expect(chooseTrump(t,['card2','card5'],l,false)).toBe(1)
    expect(t.worlds.every(w=>!w.draws.includes(w.foe-10))).toBe(true)
  })

  it('未揭示时调换随机序列不会改变道具判断', () => {
    const {engine,p} = setup(2)
    p.limits.newRound(2)
    p.boss.items = ['saw','aegis','hammer']
    p.cylinder.chambers = ['blank','live']
    const before = p.chooseBossItem()
    p.cylinder.chambers.reverse()
    expect(p.chooseBossItem()).toBe(before)
    engine.destroy()
  })
})

it('重试恢复层首双方的清单、血量、计数；旧档缺少对手清单仍可读取', () => {
  const {engine,p} = setup(1)
  const data = new Map<string,string>()
  const win = {localStorage:{getItem:(k:string)=>data.get(k),setItem:(k:string,v:string)=>data.set(k,v)}} as unknown as Window
  data.set(checkpointKey,JSON.stringify({v:1,levelIndex:1,carryOver:['sedative']}))
  expect(readCheckpoint(win)?.bossCarryOver).toEqual([])
  writeCheckpoint(win,{levelIndex:1,runRounds:7,carryOver:['sedative'],bossCarryOver:['saw']})
  const cp=readCheckpoint(win)!
  engine.startAtLevel(cp.levelIndex,cp.carryOver,cp.runRounds,cp.bossCarryOver)
  p.player.items=[]
  p.boss.items=[]
  p.limits.newRound(4)
  p.limits.useItem('saw')
  p.phase='gameOver'
  expect(engine.retryLevel()).toBe(true)
  expect(p.player.items).toEqual(['sedative'])
  expect(p.boss.items).toEqual(['saw'])
  expect(p.runRounds).toBe(7)
  expect(p.player.hp).toBe(3)
  p.limits.newRound(3)
  expect(p.limits.canUse('saw')).toBe(true)
  engine.destroy()
})
