import type { ItemId, TrumpId } from './original/game/GameEngine.ts';

// Handbook copy only. The short prompts during play have their own space limits.
export const RULES: ReadonlyArray<{ title: string; body: string }> = [
  {
    title: '胜利条件',
    body: '击败三层讨债人，赎回你的血契。你的生命归零，挑战失败。',
  },
  {
    title: '牌局目标',
    body: '目标默认为 21 点，血注可改为 24 或 27 点。双方都没爆牌时，点数高的赢。',
  },
  {
    title: '开局发牌',
    body: '双方各发一张明牌、一张暗牌。双方共用 1～11 共 11 张数字牌，每个数字只有一张。每回合重新洗牌。',
  },
  {
    title: '要牌与停牌',
    body: '要牌就再抽一张，停牌就保留当前点数。双方都停牌后结算。你停牌后，若对手又要牌，且你还没满点或爆牌，就能再次行动。',
  },
  {
    title: '爆牌',
    body: '超过目标就爆牌，只能打王牌或停牌。结算时，只有一方爆牌则该方输。双方都爆牌，点数小的赢。',
  },
  {
    title: '王牌',
    body: '每回合双方各抽 2 张王牌。每次要牌有 15% 的机会再抽 1 张。回合结束时，手里最多留下最后一张王牌。',
  },
  {
    title: '重新停牌',
    body: '有人打出王牌后，双方第一次都停牌时不结算。若没人再用王牌，双方再次停牌才结算。',
  },
  {
    title: '满点与平局',
    body: '正好达到目标并获胜，额外获得 1 件随机道具。同点则平局，双方各得 1 件道具，跳过裁决。背包已满时不再领取。',
  },
  {
    title: '裁决阶段',
    body: '赢家先裁决。选对手遇到空膛，裁决权交给对手。选自己遇到空膛，本回合直接结束。实弹基础伤害为 1 点，空膛不扣血。点数不影响伤害。',
  },
  {
    title: '道具与补给',
    body: '比点时用王牌，轮到你裁决时才能用道具。背包最多放 8 件。过关后，双方自动领取下一层的开局补给。',
  },
  {
    title: '重装补给',
    body: '第一层开局为 1 实 1 空，顺序随机。用完后重新抽取组合，双方各得一份本层补给。',
  },
  {
    title: '快捷键',
    body: 'H 要牌，S 停牌，Esc 暂停或返回。翻阅手册时，用左右方向键或点击页角翻页。',
  },
];

const requestCard = (rank: number) => '抽取数字 ' + rank + '。若牌堆中没有 ' + rank + '，仍会消耗这张王牌。';

export const TRUMP_GUIDE: Readonly<Record<TrumpId, string>> = {
  go24: '将本回合目标改为 24 点，替换之前的血注。',
  go27: '将本回合目标改为 27 点，替换之前的血注。',
  remove: '将对手最后一张明牌放回牌堆。',
  return: '将自己最后一张明牌放回牌堆。',
  exchange: '交换双方最后一张明牌。',
  card2: requestCard(2),
  card3: requestCard(3),
  card4: requestCard(4),
  card5: requestCard(5),
  card6: requestCard(6),
  card7: requestCard(7),
  happiness: '双方各抽一张王牌。',
  destroy: '取消对手的血注，目标恢复为 21 点。对手没有血注时，这张牌无效。',
  love: '强制对手抽 1 张牌。优先抽不会爆牌的最大数字。如果抽哪张都会爆，就抽最小数字。',
};

export const ITEM_GUIDE: Readonly<Record<ItemId, string>> = {
  magnifier: '只有你能看到下一发是实弹还是空膛。',
  sedative: '恢复 1 点生命。满血时无法使用。',
  saw: '你的下一次实弹伤害 +1。遇到空膛，效果保留。',
  handcuffs: '下次你选对手遇到空膛时，仍由你继续裁决。',
  aegis: '移除下一发。双方都能看到移除的是实弹还是空膛。',
  hammer: '下一发实弹变空膛，空膛变实弹。',
  iou: '50% 概率失去 2 点生命，50% 概率恢复 1 点生命。',
  gloves: '偷取对手 1 件道具并立即使用。不能偷手套。若无法使用，归还道具并保留手套。',
};
