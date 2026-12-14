import type { TableControlHost } from './table-controls.ts';

// Startup and the live game use the same prompt. Keep the progress meter above it.
export const landscapeHint = `<section class="ba-rotate" aria-label="旋转设备">
  <div class="ba-rotate-phone" aria-hidden="true"></div>
  <strong>推荐横屏游玩</strong>
  <span>请将手机横过来，画面会自动切换</span>
  <small>若画面未旋转，请关闭竖屏锁定</small>
</section>`;

export const landscapeStyle = `
  .ba-portrait { visibility:hidden }
  .ba-rotate {
    position:fixed;inset:0;z-index:2147483645;display:none;pointer-events:auto;
    flex-direction:column;justify-content:center;align-items:center;
    padding:0 16px 5vh;text-align:center;user-select:none;touch-action:none;
    color:#f2d5ab;font:15px/1.6 "Songti SC",SimSun,serif;letter-spacing:.06em;
    background:radial-gradient(ellipse at 50% 40%,#371810df,#0d0809fa 70%);
  }
  .ba-rotate-phone {
    position:relative;width:36px;height:68px;border:2px solid #ebc492;border-radius:7px;
    box-shadow:0 0 25px #d055291a,inset 0 0 12px #d055291a;
    animation:ba-phone-turn 2.8s ease-in-out infinite;
  }
  .ba-rotate-phone:after {
    content:"";position:absolute;bottom:4px;left:30%;width:40%;height:2px;background:#edb786;
  }
  @keyframes ba-phone-turn {0%,14%{transform:rotate(0)}48%,90%{transform:rotate(-90deg)}100%{transform:rotate(-90deg);opacity:0}}
  @media(prefers-reduced-motion:reduce){.ba-rotate-phone{animation:none;transform:rotate(-90deg)}}
  .ba-rotate strong{font-size:clamp(21px,6vw,28px);font-weight:normal;letter-spacing:.16em;margin:4vh 0 12px}
  .ba-rotate small{font-size:13px;color:#c5957f;margin-top:5px}
  #ba-flight .ba-rotate{position:absolute;z-index:0}
  @media (pointer:coarse) and (orientation:portrait){
    #ba-flight .ba-rotate{display:flex}
    #ba-flight .flight-meter,#ba-flight button{z-index:1}
  }
  html:not([data-ba-flight]) body > .ba-rotate:not([hidden]){display:flex}
`;

export function attachLandscapeHint(root: HTMLElement, mode: TableControlHost['controlMode']) {
  const doc = root.ownerDocument;
  const win = doc.defaultView!;
  const style = doc.createElement('style');
  style.textContent = landscapeStyle;
  doc.head.append(style);
  const template = doc.createElement('template');
  template.innerHTML = landscapeHint;
  const hint = template.content.firstElementChild as HTMLElement;
  doc.body.append(hint);
  const coarse = win.matchMedia('(pointer: coarse)');
  const portrait = win.matchMedia('(orientation: portrait)');
  // The engine owns root.inert while loading. Never restore that transient flag.
  const sync = () => {
    const active = portrait.matches && (coarse.matches || mode?.read() === 'touch');
    hint.hidden = !active;
    root.classList.toggle('ba-portrait', active);
  };
  const unsubscribe = mode?.subscribe(sync);
  coarse.addEventListener('change', sync);
  portrait.addEventListener('change', sync);
  sync();
  return () => {
    unsubscribe?.();
    coarse.removeEventListener('change', sync);
    portrait.removeEventListener('change', sync);
    root.classList.remove('ba-portrait');
    hint.remove();
    style.remove();
  };
}
