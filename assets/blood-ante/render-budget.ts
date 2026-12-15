// ForgeAX applies these limits to the 3D drawing buffer only. The engine
// still owns aspect, resizing and pointer coordinates. Keep the HUD native.
const mobileSizes = [[800,360],[960,432],[1120,504],[1280,576]] as const;
const desktopSizes = [[1440,810],[1728,972],[1920,1080],null] as const;
export const budgetChannel = 'blood-ante.render-budget';
export const qualityChange = 'ba-quality-change';

export function renderBudget(mobile: boolean, initial: string) {
  let mode = initial;
  let tier = mobile ? 2 : 3;
  let slow = 0, fast = 0, cooldown = 0;
  const sizes = mobile ? mobileSizes : desktopSizes;
  return {
    size() {
      if (mode === 'high') return null;
      if (mode === 'low') return sizes[0];
      if (mode === 'balanced') return sizes[2];
      return sizes[tier] ?? null;
    },
    limit() {
      if (mode === 'high') return null;
      return mobile ? 60 : null;
    },
    select(next: string) {
      mode = next;
      slow = fast = cooldown = 0;
    },
    // Samples cover a second of admitted engine frames, not UI callbacks.
    // Require sustained pressure, and recover much more slowly than we drop.
    sample(fps: number, corridorActive = false) {
      if (mode !== 'auto' || !Number.isFinite(fps) || fps <= 0) return false;
      if (cooldown > 0) { cooldown--; return false; }
      slow = fps < (mobile ? 43 : 49) ? slow + 1 : 0;
      fast = !(mobile && corridorActive) && fps >= (mobile ? 56 : 59) ? fast + 1 : 0;
      if (slow >= 2 && tier > 0) tier--;
      else if (fast >= 10 && tier < sizes.length - 1) tier++;
      else return false;
      cooldown = 3;
      slow = fast = 0;
      return true;
    },
  };
}

export function installBudget(doc: Document, port: MessagePort, mobile: boolean, quality: string,
  limit: (fps: number | null) => void) {
  const budget = renderBudget(mobile, quality);
  const canvas = doc.querySelector('canvas:not(#ba-flight canvas)');
  const attrs = ['data-forgeax-render-width-limit', 'data-forgeax-render-height-limit'];
  const original = attrs.map(name => canvas?.getAttribute(name) ?? null);
  function apply() {
    const size = budget.size();
    attrs.forEach((name, i) => {
      const old = original[i];
      const cap = size?.[i];
      if (!cap && !old) canvas?.removeAttribute(name);
      else canvas?.setAttribute(name, cap ? String(Number(old) > 0 ? Math.min(Number(old), cap) : cap) : old!);
    });
  }
  const change = (event: Event) => {
    budget.select((event as CustomEvent<string>).detail);
    limit(budget.limit());
    apply();
  };
  const measure = ({ data }: MessageEvent) => {
    if (data?.channel !== budgetChannel || doc.hidden || doc.documentElement.hasAttribute('data-ba-flight')
      || doc.documentElement.hasAttribute('data-ba-platform-paused')) return;
    if (budget.sample(data.fps, data.corridorActive)) apply();
  };
  limit(budget.limit());
  apply();
  doc.addEventListener(qualityChange, change);
  port.addEventListener('message', measure);
  return () => {
    doc.removeEventListener(qualityChange, change);
    port.removeEventListener('message', measure);
    budget.select('high');
    apply();
    limit(null);
  };
}
