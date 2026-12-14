import { paperBook } from './guide-paper.ts';
import { ITEM_GUIDE, RULES, TRUMP_GUIDE } from './rules.ts';
import { ITEM_CATALOG, ITEM_IDS, LEVELS, LEVEL_UNLOCKS, TRUMP_CATALOG, TRUMP_IDS, type GameSnapshot } from './original/game/GameEngine.ts';
import { itemFlavor, narrativeLog } from './table-copy.ts';

export type GuidePage = '规则' | '道具图鉴' | '王牌图鉴' | '战报';

export function guide(root: HTMLElement, resetTips: () => void, rustle: () => void) {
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
      const row = element(body, 'section', '', 'ba-rule');
      element(row, 'small', String(index + 1).padStart(2, '0'));
      element(row, 'h3', rule.title);
      element(row, 'p', rule.body);
    });
    const levels = element(body, 'section', '', 'ba-levels');
    element(levels, 'h3', '三层结构');
    const table = element(levels, 'table');
    const top = element(table, 'thead');
    const group = element(top, 'tr');
    element(group, 'th', '层数').rowSpan = 2;
    element(group, 'th', '生命值').colSpan = 2;
    element(group, 'th', '每人补给').colSpan = 2;
    const head = element(top, 'tr');
    for (const title of ['你','对手','开局','重装']) {
      element(head, 'th', title).scope = 'col';
    }
    const rows = element(table, 'tbody');
    for (const level of LEVELS) {
      const row = element(rows, 'tr');
      element(row, 'th', String(level.id)).scope = 'row';
      for (const n of [level.playerHp, level.hp, level.supply, level.reloadSupply ?? 0]) {
        element(row, 'td', String(n));
      }
    }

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
  const renderChapter = (tab: Exclude<GuidePage,'战报'>, body: HTMLElement) => {
    if (tab === '规则') return renderRules(body);
    const card = (glyph: string, name: string) => {
      const row = element(body, 'article', '', 'ba-entry');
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
        element(copy, 'p', TRUMP_GUIDE[id]);
      }
    } else {
      for (const id of ITEM_IDS) {
        const def = ITEM_CATALOG[id];
        const copy = card(def.glyph, def.name);
        const tier = LEVEL_UNLOCKS.findIndex(ids => ids.includes(id));
        element(copy, 'p', ITEM_GUIDE[id]);
        element(copy, 'i', itemFlavor(id));
        element(copy, 'small', tier < 1 ? '初始可用' : '第 ' + (tier + 1) + ' 层解锁');
      }
    }
  };
  let clearBook: (()=>void) | undefined;
  const clear = () => { clearBook?.(); clearBook=undefined; };
  const open = (state: GameSnapshot | null, page: GuidePage, done: () => void) => {
    clear();
    dialog.replaceChildren();
    dialog.classList.toggle('ba-book',page!=='战报');
    dialog.dataset.page=page;
    dialog.onclose = () => { clear(); done(); };
    dialog.setAttribute('aria-label', page === '战报' ? '战报' : '规则与图鉴');
    const bar = element(dialog, 'header');
    const nav = element(bar, 'nav');
    const close = element(bar, 'button', '关闭 ESC');
    close.onclick = () => dialog.close();
    if (page === '战报') {
      element(nav, 'h2', '战报');
      if (state) renderLog(element(dialog,'div'),state);
    }
    dialog.showModal();
    if (page !== '战报') {
      try {
        clearBook = paperBook(dialog,nav,page,renderChapter,rustle);
      } catch (error) {
        dialog.onclose=null;
        dialog.close();
        throw error;
      }
    }
    (nav.querySelector<HTMLButtonElement>('[aria-pressed=true]') ?? close).focus({preventScroll:true});
    dialog.scrollTop = 0;
  };
  dialog.onclick = e => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
  };
  return { open, get visible() { return dialog.open; }, dispose() { clear(); dialog.onclose = null; dialog.remove(); } };
}
