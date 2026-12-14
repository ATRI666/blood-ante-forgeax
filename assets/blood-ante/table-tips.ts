import { TRUMP_CATALOG, type GameEvent } from './original/game/GameEngine.ts';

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

// The item animation and history already present the result of a successful use.
export function tableNotice(event: GameEvent): string | undefined {
  switch (event.type) {
    case 'notice': return event.message;
    case 'trumpPlayed':
      if (event.actor === 'player' && event.trump !== 'happiness')
        return TRUMP_CATALOG[event.trump].name + ' · ' + event.detail;
      break;
  }
}
