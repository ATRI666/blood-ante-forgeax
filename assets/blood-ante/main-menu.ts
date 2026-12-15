import { qualityChange } from './render-budget.ts';
import { readSettings, settingsKey } from './scene-audio.ts';
import type { OpeningTrack } from './flight/music.ts';
import type { SoundEngine } from './original/audio/SoundEngine.ts';
import { menuStyle } from './main-menu-style.ts';
import { tableSkin } from './table-skin.ts';
import { tutorialHistory } from './table-tips.ts';
import { guide } from './table-guide.ts';

export function mainMenu(root: HTMLElement, sound: SoundEngine, level: number | null, start: (resume: boolean) => void) {
  const doc = root.ownerDocument, win = doc.defaultView!;
  const music = doc.querySelector<OpeningTrack>('#ba-opening-music')?.music;
  const history = tutorialHistory(win);
  const add = <K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, text = '', cls = '') => {
    const el = doc.createElement(tag);
    el.className = cls;
    el.textContent = text;
    parent.append(el);
    return el;
  };
  const skin = add(doc.head, 'style', tableSkin + menuStyle);
  const menu = add(root, 'div', '', 'ba-title');
  menu.dataset.title = '';
  const mark = add(menu, 'div', 'BLOOD', 'mark');
  add(mark, 'span', 'ANTE');
  add(menu, 'div', '赴约', 'invitation');
  const nav = add(menu, 'nav');
  nav.setAttribute('aria-label', '主菜单');
  const dialog = add(root, 'dialog', '', 'ba-menu-dialog');
  const alert = add(menu, 'div');
  alert.setAttribute('role','status');
  const keys: HTMLButtonElement[] = [];
  let book: ReturnType<typeof guide> | undefined;
  let alive = true, leaving = false, exited = false;
  let lastSound = -Infinity;
  const reduced = win.matchMedia('(prefers-reduced-motion: reduce)');
  const rustle = () => {
    const now = win.performance.now();
    if (now - lastSound < 90 || !sound.isReady || !sound.masterVolume) return;
    lastSound = now;
    sound.playMenuRustle();
  };
  // A pointer hover alone cannot unlock Web Audio in a fresh browser profile.
  const activate = () => {
    if (leaving || exited || !alive) return;
    void sound.unlock().then(() => {
      if (!alive || exited || doc.hidden) return;
      sound.startCorridorDrone();
      rustle();
    }).catch(() => {});
  };
  const visibility = () => {
    if (doc.hidden) sound.suspend();
    else if (!exited && sound.isReady) sound.resume();
  };
  const choose = (button: HTMLButtonElement) => {
    if (leaving || dialog.open || book?.visible || button.hasAttribute('data-active')) return;
    for (const item of keys) item.toggleAttribute('data-active', item === button);
    if (sound.isReady) rustle();
    else if (win.navigator.userActivation?.hasBeenActive) activate();
  };
  const option = (name: string, action: () => void, detail?: string) => {
    const b = add(nav,'button');
    b.type = 'button';
    const label = add(b,'span',name);
    if (detail) {
      b.className = 'ba-resume';
      add(label,'small',detail);
      b.setAttribute('aria-label',name + ' · ' + detail);
    }
    keys.push(b);
    b.onpointerenter = b.onfocus = () => choose(b);
    b.onclick = () => {
      if (leaving || dialog.open || book?.visible) return;
      choose(b);
      activate();
      action();
    };
    return b;
  };
  const arrows = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented || leaving || dialog.open || book?.visible) return;
    const i = keys.findIndex(b => b.hasAttribute('data-active'));
    const delta = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (delta || e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      activate();
      keys[e.key === 'Home' ? 0 : e.key === 'End' ? keys.length - 1 : (i + delta + keys.length) % keys.length]!.focus();
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!e.repeat) keys[i]?.click();
    }
  };
  const open = (title: string) => {
    dialog.replaceChildren();
    dialog.setAttribute('aria-label', title);
    add(dialog,'h2',title);
  };
  const button = (parent: HTMLElement, label: string, click: () => void, cls = '') => {
    const b = add(parent,'button',label,cls);
    b.type = 'button';
    b.onclick = click;
    return b;
  };
  let { volume, quality, muted } = readSettings(win);
  const qualityNames = {auto:'自动',high:'高',balanced:'均衡',low:'低'};
  const settings = () => {
    open('设置');
    const row = (label: string) => {
      const line = add(dialog,'div','','line');
      add(line,'span',label);
      return line;
    };
    const soundRow = add(row('音量'),'div','','volume');
    const range = add(soundRow,'input');
    range.type = 'range';
    range.min = '0';
    range.max = '100';
    range.step = '5';
    range.value = String(Math.round(volume * 100));
    range.setAttribute('aria-label','主音量');
    const mute = button(soundRow, '', () => {
      muted = !muted;
      if (!muted && !volume) volume = .5;
      save();
      rustle();
    });
    mute.title = '点击切换静音';
    const select = add(row('画质'),'select');
    select.setAttribute('aria-label','画质');
    for (const [id,label] of Object.entries(qualityNames)) add(select,'option',label).value = id;
    select.value = quality;
    const screen = button(row('全屏'),'',async () => {
      try {
        if (doc.fullscreenElement) await doc.exitFullscreen();
        else await doc.documentElement.requestFullscreen();
      } catch { note.textContent = '当前窗口无法切换全屏，请使用浏览器的全屏功能。'; }
    });
    const syncScreen = () => {
      screen.textContent = doc.fullscreenElement ? '退出全屏' : '进入全屏';
    };
    syncScreen();
    doc.addEventListener('fullscreenchange',syncScreen);
    dialog.onclose = () => doc.removeEventListener('fullscreenchange',syncScreen);
    const lesson = button(row('新手教程'),'',() => {
      if (history.has('trial')) history.reset();
      else history.mark('trial');
      showLesson();
    });
    const tips = add(dialog,'p','','note');
    const showLesson = () => {
      const enabled = !history.has('trial');
      lesson.setAttribute('aria-pressed',String(enabled));
      lesson.textContent = enabled ? '已开启' : '已关闭';
      tips.textContent = enabled ? '下次从左门开局时进入试局，继续存档不受影响。' : '从左门开局将跳过试局。';
    };
    showLesson();
    const note = add(dialog,'p','','note');
    note.setAttribute('role','status');
    const reflect = () => {
      range.value = String(Math.round(volume * 100));
      mute.textContent = muted ? '已静音' : range.value + '%';
      mute.setAttribute('aria-label',muted ? '取消静音' : '静音');
      mute.setAttribute('aria-pressed', String(muted));
    };
    function save() {
      sound.setMasterVolume(muted ? 0 : volume);
      music?.setVolume(sound.masterVolume);
      reflect();
      try { win.localStorage.setItem(settingsKey,JSON.stringify({v:1,volume,muted,quality})); }
      catch { note.textContent = '浏览器无法保存设置。'; }
    }
    range.oninput = () => { volume = Number(range.value)/100; muted = false; save(); };
    range.onchange = rustle;
    select.onchange = () => {
      quality = select.value;
      save();
      doc.dispatchEvent(new CustomEvent(qualityChange, { detail: quality }));
      rustle();
    };
    reflect();
    button(add(dialog,'footer'),'返回',() => dialog.close());
    dialog.showModal();
  };
  const handbook = () => {
    alert.textContent = '';
    try {
      // Keep the guide in the client bundle. Only its dialog is created on demand.
      book ??= guide(root, history.reset, () => sound.playPageTurn());
      book.open(null,'规则',() => {});
    } catch (error) {
      console.error('打开血契手册失败', error);
      alert.textContent = '手册加载失败，请重试。';
    }
  };
  const exit = () => {
    open('退出游戏');
    add(dialog,'p',level ? '确认退出？下次可以从第 ' + level + ' 层继续。' : '确认离开这次赴约？');
    const footer = add(dialog,'footer');
    button(footer,'取消',() => dialog.close());
    button(footer,'确认退出',() => {
      exited = true;
      music?.setExited(true);
      sound.stopCorridorDrone(.25);
      if (doc.fullscreenElement) void doc.exitFullscreen().catch(() => {});
      if (win.opener) win.close();
      open('已退出游戏');
      add(dialog,'p','现在可以关闭这个标签页。');
      button(add(dialog,'footer'),'返回主界面',() => dialog.close()).focus();
    },'confirm');
    dialog.onclose = () => {
      if (exited) { exited = false; music?.setExited(false); activate(); }
    };
    dialog.showModal();
  };
  dialog.onclick = e => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
  };
  const leave = (resume: boolean) => {
    if (leaving) return;
    leaving = true;
    music?.fade();
    menu.inert = true;
    menu.classList.add('inactive');
    start(resume);
  };
  const first = option('开始赴约',() => leave(false));
  first.setAttribute('aria-label','开始赴约 · 走进走廊');
  if (level) option('继续赴约',() => leave(true),'第 ' + level + ' 层');
  option('血契手册',handbook);
  option('设置',settings);
  option('退出游戏',exit);
  first.setAttribute('data-active','');
  const unlockOnGesture = () => {
    if (sound.isReady || !alive || leaving) return;
    void sound.unlock().then(() => {
      if (alive && !leaving && !exited && !doc.hidden) sound.startCorridorDrone();
    }).catch(() => {});
  };
  win.addEventListener('pointerdown',unlockOnGesture,{once:true});
  win.addEventListener('keydown',unlockOnGesture,{once:true});
  win.addEventListener('keydown',arrows);
  doc.addEventListener('visibilitychange',visibility);
  return {
    async fade(resume: boolean) {
      const duration = reduced.matches ? 0 : 520;
      const target = resume ? root : menu;
      if (resume) target.style.backgroundColor = '#000';
      const frames = resume ? [{backgroundColor:'transparent'},{backgroundColor:'#000'}] : [{opacity:1},{opacity:0}];
      const fade = target.animate(frames,{duration,easing:'ease-in-out',fill:'forwards'});
      if (resume) menu.animate([{opacity:1},{opacity:0}],{duration:duration*.8,fill:'forwards'});
      await fade.finished.catch(() => {});
    },
    dispose() {
      alive = false;
      if (!leaving) music?.dispose();
      win.removeEventListener('pointerdown',unlockOnGesture);
      win.removeEventListener('keydown',unlockOnGesture);
      win.removeEventListener('keydown',arrows);
      doc.removeEventListener('visibilitychange',visibility);
      if (dialog.open) dialog.close();
      book?.dispose();
      skin.remove();
      dialog.remove();
      menu.remove();
    },
  };
}
