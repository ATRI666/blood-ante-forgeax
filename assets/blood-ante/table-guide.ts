import { RULES } from './rules.ts';
import { ITEM_CATALOG, ITEM_IDS, LEVELS, LEVEL_UNLOCKS, TRUMP_CATALOG, TRUMP_IDS, type GameSnapshot } from './original/game/GameEngine.ts';
import { bossName, itemFlavor, narrativeLog } from './table-copy.ts';

export type GuidePage = '规则' | '道具图鉴' | '王牌图鉴' | '战报';

export function guide(root: HTMLElement, resetTips: () => void) {
  const doc = root.ownerDocument;
  const dialog = doc.createElement('dialog');
  dialog.className = 'ba-guide';
  root.append(dialog);
  const element = <T extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: T, text = '', cls = '') => {
    const node = doc.createElement(tag);
    node.className = cls;
    node.textContent = text;
    parent.append(node);
    return node;
  };
  const renderRules = (body: HTMLElement) => {
    RULES.forEach((rule, index) => {
      const row = element(body, 'section');
      element(row, 'small', String(index + 1).padStart(2, '0'));
      element(row, 'h3', rule.title);
      element(row, 'p', rule.body);
    });
    const levels = element(body, 'section', '', 'ba-levels');
    element(levels, 'h3', '三层结构');
    const list = element(levels, 'div');
    LEVELS.forEach((level, index) => {
      const entry = element(list, 'p');
      element(entry, 'span', '第 ' + (index + 1) + ' 层 · ' + bossName(index));
      element(entry, 'br');
      entry.append('你 ' + level.playerHp + ' / 它 ' + level.hp + ' · 补给 ' + level.supply);
    });
    // 保留新版的教程重看入口，不在牌桌上增加按钮。
    const reset = element(body, 'button', '重新开启试局与首次提示', 'ba-reset');
    reset.onclick = () => {
      resetTips();
      reset.disabled = true;
      reset.textContent = '已开启，下次从左门新开对局可重看试局';
    };
  };
  const renderLog = (body: HTMLElement, state: GameSnapshot) => {
    for (const line of state.log.slice(-60)) {
      const p = element(body, 'p');
      const text = narrativeLog(line, state.levelIndex);
      let last = 0;
      for (const m of text.matchAll(/(\d+)(?=\s*(实|空))/g)) {
        p.append(text.slice(last, m.index));
        element(p, 'span', m[1]).style.color = m[2] === '实' ? '#ff5a3c' : '#4f9dff';
        last = m.index! + m[0].length;
      }
      p.append(text.slice(last));
    }
  };
  const open = (state: GameSnapshot | null, page: GuidePage, done: () => void) => {
    dialog.replaceChildren();
    dialog.onclose = done;
    dialog.setAttribute('aria-label', page === '战报' ? '战报' : '规则与图鉴');
    const bar = element(dialog, 'header');
    const nav = element(bar, 'nav');
    const close = element(bar, 'button', '关闭 ESC');
    close.onclick = () => dialog.close();
    const body = element(dialog, 'div');
    const draw = (tab: GuidePage) => {
      dialog.dataset.page = tab;
      dialog.scrollTop = 0;
      body.replaceChildren();
      for (const b of nav.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.textContent === tab));
      if (tab === '战报') { if (state) renderLog(body, state); return; }
      if (tab === '规则') return renderRules(body);
      const card = (glyph: string, name: string) => {
        const row = element(body, 'article');
        element(row, 'span', glyph);
        const copy = element(row, 'div');
        element(copy, 'h3', name);
        return copy;
      };
      if (tab === '王牌图鉴') {
        for (const id of TRUMP_IDS) {
          const def = TRUMP_CATALOG[id];
          const copy = card(def.glyph, def.name);
          element(copy, 'small', def.enName);
          element(copy, 'p', def.summary);
        }
      } else {
        for (const id of ITEM_IDS) {
          const def = ITEM_CATALOG[id];
          const copy = card(def.glyph, def.name);
          const tier = LEVEL_UNLOCKS.findIndex(ids => ids.includes(id));
          element(copy, 'p', def.summary);
          element(copy, 'i', itemFlavor(id));
          element(copy, 'small', tier < 1 ? '初始可用' : '第 ' + (tier + 1) + ' 层解锁');
        }
      }
    };
    if (page === '战报') element(nav, 'h2', '战报');
    else for (const tab of ['规则', '王牌图鉴', '道具图鉴'] as const) {
      element(nav, 'button', tab).onclick = () => draw(tab);
    }
    draw(page);
    dialog.showModal();
    (nav.querySelector<HTMLButtonElement>('[aria-pressed=true]') ?? close).focus({preventScroll:true});
    dialog.scrollTop = 0;
  };
  dialog.onclick = e => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
  };
  return { open, get visible() { return dialog.open; }, dispose() { dialog.onclose = null; dialog.remove(); } };
}
