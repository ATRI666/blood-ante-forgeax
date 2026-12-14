import { bossName, levelTitle } from './table-copy.ts';
import { ITEM_CATALOG, type GameSnapshot, type ItemId } from './original/game/GameEngine.ts';

export function tableOverlays(panel: HTMLElement, events: {
  resume(): void; rules(): void; retry(): void; restart(): void;
  quality(): string; setQuality(value: string): void;
}) {
  const doc = panel.ownerDocument;
  const add = <K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, text = '', cls = '') => {
    const el = doc.createElement(tag);
    el.className = cls;
    el.textContent = text;
    parent.append(el);
    return el;
  };
  const banner = add(panel, 'div', '', 'ba-banner');
  const loot = add(panel, 'div', '', 'ba-banner');
  loot.dataset.beat = 'loot';
  const rest = add(panel, 'div', '', 'ba-rest');
  rest.hidden = true;
  rest.setAttribute('role', 'dialog');
  rest.setAttribute('aria-modal', 'true');
  const button = (parent: HTMLElement, text: string, action: () => void, tone = 'ghost') => {
    const b = add(parent, 'button', text, 'metal-btn metal-btn--' + tone);
    b.onclick = action;
    return b;
  };
  const pause = (box: HTMLElement, state: GameSnapshot) => {
    add(box, 'small', 'THE TABLE WAITS');
    add(box, 'h2', '暂停');
    add(box, 'p', state.phase === 'supply' ? '补给计时已冻结，继续后按剩余时间走。' : '轮盘、子弹与呼吸都停在原处。');
    const stack = add(box, 'div', '', 'ba-stack');
    button(stack, '继续', events.resume, 'primary');
    const select = add(add(stack, 'label', '画质'), 'select');
    for (const [id, name] of Object.entries({ auto:'自动', high:'高', balanced:'均衡', low:'低' })) {
      add(select, 'option', name).value = id;
    }
    select.value = events.quality();
    select.onchange = () => events.setQuality(select.value);
    button(stack, '查看血契', events.rules);
    button(stack, '重新开始', events.restart);
    button(stack, '回到主界面', () => doc.defaultView?.location.reload());
  };
  const finish = (box: HTMLElement, s: GameSnapshot) => {
    box.className = 'ba-stats';
    const won = s.phase === 'victory';
    add(box, 'small', won ? 'DEBT PAID IN BLOOD' : 'STITCHED INTO THE LEDGER');
    add(box, 'h2', won ? '血契已赎' : '补针完成');
    add(box, 'p', won
      ? '三层二十一袋血已清，缝线里的那声回响终于停了。你攥着半张染血的契纸、端着发烫的枪口走出地下室——可走廊尽头的灯，和另一扇铁门后的牌桌，依然亮着。'
      : '你的名字填上了「小棠」下方那道新鲜的空槽。血袋空了，针脚合上了，走廊尽头的灯还在等下一位签契的人。');
    const stats = add(box, 'dl');
    const tier = '第 ' + (s.levelIndex + 1) + ' 层';
    const pairs = won ? [['层数','3 / 3'], ['残存生命',String(s.player.hp)], ['回合数',String(s.round)]]
      : [['倒下于',tier + ' · ' + levelTitle(s.levelIndex)], ['回合数',String(s.round)], ['对手',bossName(s.levelIndex)]];
    for (const [key, value] of pairs) {
      const cell = add(stats, 'div');
      add(cell, 'dt', key);
      add(cell, 'dd', value);
    }
    const row = add(box, 'footer');
    button(row, won ? '再次推开铁门' : '重新坐上牌桌', events.restart, 'primary');
    if (!won) button(row, '从' + tier + '重来', events.retry, 'secondary');
    button(row, '查看血契', events.rules);
  };
  let current = '';
  let lootTimer: ReturnType<typeof setTimeout> | undefined;
  return {
    unlock(level: number, items: readonly ItemId[]) {
      clearTimeout(lootTimer);
      loot.replaceChildren();
      add(loot, 'small', '第 ' + (level - 1) + ' 层已清空 · 解锁新道具');
      const line = add(loot, 'p');
      for (const id of items) {
        add(line, 'b', ITEM_CATALOG[id].glyph);
        line.append(ITEM_CATALOG[id].name + '　');
      }
      add(loot, 'footer', '正在前往第 ' + level + ' 层……');
      lootTimer = setTimeout(() => loot.replaceChildren(), 5200);
    },
    sync(s: GameSnapshot, guidePause: boolean) {
      const phase = s.phase;
      banner.replaceChildren();
      banner.dataset.beat = phase;
      if (phase === 'supply' || phase === 'bossSupply') {
        const mine = phase === 'supply';
        add(banner, 'small', mine ? 'BEFORE THE NEXT DOOR　' : 'SAME TABLE, ONE MORE HAND　');
        banner.append(mine ? '门前的补给' : '它也收走了补给');
        if (mine) {
          add(banner, 'small', s.paused ? '　已暂停' : '　全部带走');
          add(banner, 'p', s.supplyOptions.map(id => ITEM_CATALOG[id].name).join('　'));
        }
        add(banner, 'footer', mine ? '补给随身 · 下一道门即将开启' : '补给收进斗篷 · 下一层的门就快开了');
      } else if (phase === 'execution') {
        add(banner, 'small', '屏住呼吸');
        add(banner, 'footer', '空格跳过');
      }
      const mode = phase === 'gameOver' || phase === 'victory' ? phase : s.paused && !guidePause ? 'pause' : '';
      if (current === mode) return;
      current = mode;
      rest.replaceChildren();
      rest.hidden = !mode;
      for (const node of panel.children) if (node !== rest) (node as HTMLElement).inert = !!mode;
      if (!mode) return;
      const box = add(rest, 'section');
      if (mode === 'pause') pause(box, s);
      else finish(box, s);
      rest.setAttribute('aria-label', box.querySelector('h2')!.textContent!);
      if (doc.defaultView?.matchMedia('(pointer:coarse)').matches !== true) box.querySelector('button')?.focus({preventScroll:true});
    },
    dispose() { clearTimeout(lootTimer); }
  };
}
