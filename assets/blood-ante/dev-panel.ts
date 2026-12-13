import { ITEM_CATALOG, ITEM_IDS, type GameSnapshot, type ItemId } from './original/game/GameEngine.ts';
import type { TableAction } from './table-session.ts';

export function developerPanel(root: HTMLElement, send: (action: TableAction) => void) {
  const doc = root.ownerDocument;
  const panel = doc.createElement('aside');
  panel.hidden = true;
  panel.dataset.testid = 'dev-panel';
  panel.setAttribute('aria-label', '开发者面板');
  panel.style.cssText = 'position:fixed;right:max(16px,env(safe-area-inset-right));top:50%;transform:translateY(-50%);z-index:60;width:min(256px,90vw);max-height:88dvh;overflow:auto;overscroll-behavior:contain;box-sizing:border-box;pointer-events:auto;padding:16px;background:#100e0cf5;backdrop-filter:blur(5px);border:1px solid #9a482e88;box-shadow:0 16px 45px #000a;color:#eadac4;font:12px/1.5 system-ui';
  const row = () => {
    const line = doc.createElement('div');
    line.style.cssText = 'display:flex;align-items:center;gap:8px';
    panel.append(line);
    return line;
  };
  const label = (text: string) => {
    const el = doc.createElement('div');
    el.textContent = text;
    el.style.cssText = 'margin:12px 0 4px;color:#c1ad97';
    panel.append(el);
    return el;
  };
  const control = 'box-sizing:border-box;font:11px/1.5 system-ui;color:#eadac4;border:1px solid #a8533588;background:#090706;padding:5px 8px';
  const button = (parent: HTMLElement, text: string, action: () => void) => {
    const el = doc.createElement('button');
    el.type = 'button';
    el.textContent = text;
    el.style.cssText = control + ';cursor:pointer;letter-spacing:.08em';
    el.onclick = action;
    parent.append(el);
    return el;
  };

  const presses: number[] = [];
  const title = row();
  const heading = doc.createElement('span');
  heading.textContent = '开发者面板';
  heading.style.cssText = 'flex:1;letter-spacing:.25em;color:#d7855f';
  title.append(heading);
  const close = () => {
    panel.hidden = true;
    presses.length = 0;
  };
  button(title, '✕', close).setAttribute('aria-label', '关闭开发者面板');
  const status = label('未开局');
  status.style.cssText = 'margin:10px 0 12px;color:#b4a08e;font-size:11px';
  const win = button(panel, '直接赢下这一关', () => send({type:'devWinLevel'}));
  win.style.width = '100%';
  const note = label('');
  note.style.cssText = 'margin-top:4px;font-size:10px;color:#aa9580';

  label('手牌点数（2–21）');
  const hand = row();
  const total = doc.createElement('input');
  total.type = 'number';
  total.min = '2';
  total.max = '21';
  total.setAttribute('aria-label','目标点数');
  total.style.cssText = control + ';width:64px';
  hand.append(total);
  button(hand, '应用', () => {
    if (Number.isFinite(total.valueAsNumber)) send({type:'devTotal',total:total.valueAsNumber});
  });

  label('下一枪强制');
  const chamber = row();
  button(chamber, '实弹', () => send({type:'devChamber',chamber:'live'}));
  button(chamber, '空膛', () => send({type:'devChamber',chamber:'blank'}));

  label('获取道具（满 8 件替换最早）');
  const items = row();
  const select = doc.createElement('select');
  select.setAttribute('aria-label','选择道具');
  select.style.cssText = control + ';flex:1;min-width:0';
  for (const id of ITEM_IDS) {
    const option = doc.createElement('option');
    option.value = id;
    option.textContent = ITEM_CATALOG[id].name;
    select.append(option);
  }
  items.append(select);
  button(items, '获取', () => send({type:'devItem',item:select.value as ItemId}));
  root.append(panel);

  function sync(state: GameSnapshot) {
    if (panel.hidden) return;
    status.textContent = '第 ' + (state.levelIndex+1) + ' 层 · ' + state.phase + ' · 手牌 ' + state.player.hand.total + ' 点';
    win.disabled = state.paused || !['playerTurn','bossTurn','targeting'].includes(state.phase);
    win.style.opacity = win.disabled ? '.35' : '1';
    win.style.cursor = win.disabled ? 'not-allowed' : 'pointer';
    note.textContent = win.disabled ? '清层 / 遗物 / 过场中不可用' : '赢层后选一件遗物才开下一层';
  }
  function press(state: GameSnapshot, now: number) {
    if (!panel.hidden || state.paused) return;
    presses.push(now);
    while (presses.length && now-presses[0]! > 1600) presses.shift();
    if (presses.length < 4) return;
    presses.length = 0;
    total.value = '21';
    select.value = 'magnifier';
    panel.hidden = false;
    sync(state);
  }
  return { sync, press, dispose: () => panel.remove() };
}
