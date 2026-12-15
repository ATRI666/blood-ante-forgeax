// ForgeAX applies these limits to the 3D drawing buffer only. The engine
// still owns aspect, resizing and pointer coordinates. Keep the HUD native.
// 零画质妥协策略：自动档与高画质档均保持原生分辨率且不限帧（释放 90Hz/120Hz 高刷屏潜力），
// 仅在玩家主动切到 balanced/low 档位时提供可选节能分辨率。
const mobileSizes = [[960,432],[1120,504],[1280,576],null] as const;
const desktopSizes = [[1440,810],[1728,972],[1920,1080],null] as const;
export const budgetChannel = 'blood-ante.render-budget';
export const qualityChange = 'ba-quality-change';

export function renderBudget(mobile: boolean, initial: string) {
  let mode = initial;
  const sizes = mobile ? mobileSizes : desktopSizes;
  return {
    size() {
      if (mode === 'high' || mode === 'auto') return null;
      if (mode === 'low') return sizes[0];
      if (mode === 'balanced') return sizes[2];
      return null;
    },
    limit() {
      // 解除手机端 60fps 硬锁，允许 90Hz/120Hz 手机满刷运行
      return null;
    },
    select(next: string) {
      mode = next;
    },
    sample(_fps: number, _corridorActive = false) {
      // 严守红线：不以自动降低分辨率换取帧率
      return false;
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
    apply();
  };
  const measure = ({ data }: MessageEvent) => {
    if (data?.channel !== budgetChannel || doc.hidden || doc.documentElement.hasAttribute('data-ba-flight')
      || doc.documentElement.hasAttribute('data-ba-platform-paused')) return;
    if (budget.sample(data.fps, data.corridorActive)) apply();
  };
  // Quality controls buffer dimensions only. Leave pacing to the host display.
  limit(null);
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
