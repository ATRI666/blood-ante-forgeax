import { ITEM_CATALOG, type GameEvent, type GameSnapshot, type ItemId } from './original/game/GameEngine.ts';

const itemTips: Record<ItemId, string> = {
  magnifier: '查看本次裁决的信息。', sedative: '恢复一袋血，不能超过上限。',
  saw: '下一次造成的伤害加一。', handcuffs: '阻止一次枪权转移。',
  aegis: '公开移除一次裁决结果。', hammer: '反转本次裁决结果。',
  iou: '有一半机会恢复一袋血，另一半会失去两袋血。', gloves: '取走对手的一件可用道具并立即使用。',
};

const key = 'blood-ante.tutorial.v1';
export function tutorialHistory(win: Window | null) {
  const seen = new Set<string>();
  try {
    const data: unknown = JSON.parse(win?.localStorage.getItem(key) ?? '[]');
    if (Array.isArray(data)) for (const id of data) if (typeof id === 'string') seen.add(id);
  } catch { /* Private windows still remember tips for this visit. */ }
  const save = () => {
    try { win?.localStorage.setItem(key, JSON.stringify([...seen])); } catch { /* optional */ }
  };
  return {
    has: (id: string) => seen.has(id),
    mark(id: string) { seen.add(id); save(); },
    reset() { seen.clear(); save(); },
  };
}

export function tableTips(root: HTMLElement) {
  const history = tutorialHistory(root.ownerDocument.defaultView);
  const tip = root.ownerDocument.createElement('button');
  tip.type = 'button';
  tip.hidden = true;
  tip.setAttribute('aria-live', 'polite');
  tip.title = '收起提示';
  tip.style.cssText = 'position:fixed;z-index:35;pointer-events:auto;bottom:clamp(68px,11vh,112px);left:50%;transform:translateX(-50%);max-width:min(46vw,480px);padding:8px 14px;color:#eedabb;border:0;border-block:1px solid #906e44;background:#120d09f2;font:clamp(12px,1.1vw,15px)/1.5 serif;cursor:pointer';
  root.append(tip);
  const queue = new Map<string, string>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let blocked = true;
  let current: string | undefined;
  const next = () => {
    if (blocked || current) return;
    const entry = queue.entries().next().value;
    if (!entry) return;
    const [id, text] = entry;
    current = id;
    history.mark(id);
    queue.delete(id);
    tip.textContent = text + '　×';
    tip.hidden = false;
    timer = setTimeout(dismiss, 5200);
  };
  function dismiss() {
    clearTimeout(timer);
    current = undefined;
    tip.hidden = true;
    next();
  }
  tip.onclick = dismiss;
  const enqueue = (id: string, text: string) => {
    if (!history.has(id)) queue.set(id, text);
  };
  return {
    history,
    reset() { queue.clear(); dismiss(); history.reset(); },
    event(event: GameEvent) {
      if (event.type === 'tie') enqueue('tie', '平局不进行裁决，双方各得一件道具，再开一轮。');
      if (event.type === 'checkpoint' && event.levelIndex > 0)
        enqueue('supply', '门前补给会自动带入下一层，双方都能获得新解锁的道具。');
      if (event.type === 'gameOver') { queue.clear(); dismiss(); }
    },
    sync(state: GameSnapshot, covered: boolean) {
      blocked = covered || state.paused || !state.started || !!state.trial ||
        !['playerTurn', 'targeting'].includes(state.phase) || state.inputLocked;
      if (!state.trial && state.started) {
        for (const id of state.player.items) {
          const def = ITEM_CATALOG[id];
          enqueue('item.' + id, '裁决前道具 · ' + def.name + '　' + itemTips[id]);
        }
      }
      tip.hidden = blocked || !current;
      next();
    },
    dispose() { clearTimeout(timer); tip.remove(); },
  };
}
