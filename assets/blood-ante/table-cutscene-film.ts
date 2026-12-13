import type { SoundEngine } from './original/audio/SoundEngine.ts';
import { isDocumentBackgrounded } from './original/browserVisibility.ts';
import type { DialogueChannel } from './original/narrative/dialogue.ts';

/** 16:9 高阶暗黑像素画幅（480×270，正好为 1080p 的 1/4 整数倍） */
export const FILM_WIDTH = 480;
export const FILM_HEIGHT = 270;

/** 与原版 beginLevel 黑窗保持一致，在淡出前提前唤醒引擎装弹发牌 */
export const FILM_RELOAD_TAIL = 2.6;
const FADE_IN = 0.45;
const FADE_OUT = 0.5;
const SKIP_FADE = 0.2;
const CUT_FADE = 0.16;

export type FilmSfxCue = 'door' | 'lock' | 'paper' | 'spin' | 'stitch' | 'thump' | 'scare';

export interface FilmShot {
  readonly src: string;
  readonly start: number;
  readonly end: number;
  readonly label?: string;
  readonly scale0: number;
  readonly scale1: number;
  readonly dx0: number;
  readonly dx1: number;
  readonly dy0: number;
  readonly dy1: number;
  /** 像素画布内的光源比例坐标 (0..1) */
  readonly glowX: number;
  readonly glowY: number;
  /** 光源 RGB 颜色字符串 */
  readonly glowColor: string;
}

export interface FilmLine {
  readonly text: string;
  readonly at: number;
  readonly end: number;
  readonly channel: DialogueChannel;
}

export interface FilmCue {
  readonly at: number;
  readonly sfx: FilmSfxCue;
  /** 可选：触发像素级短促画面震颤（秒） */
  readonly shake?: number;
}

export interface PixelFilmSpec {
  readonly levelIndex: 1 | 2;
  readonly title: string;
  readonly duration: number;
  readonly particleTone: 'ember' | 'ash';
  readonly shots: readonly FilmShot[];
  readonly lines: readonly FilmLine[];
  readonly cues: readonly FilmCue[];
}

const CH1_SHOTS: readonly FilmShot[] = [
  {
    src: new URL('./cutscenes/ch1-shot1.png', import.meta.url).href,
    start: 0,
    end: 2.15,
    label: '贰 · 血账房',
    scale0: 1.03,
    scale1: 1.13,
    dx0: -8,
    dx1: 6,
    dy0: 3,
    dy1: -3,
    glowX: 0.55,
    glowY: 0.24,
    glowColor: '248,162,74',
  },
  {
    src: new URL('./cutscenes/ch1-shot2.png', import.meta.url).href,
    start: 2.15,
    end: 4.55,
    scale0: 1.04,
    scale1: 1.16,
    dx0: 5,
    dx1: -7,
    dy0: 3,
    dy1: -4,
    glowX: 0.52,
    glowY: 0.56,
    glowColor: '255,134,54',
  },
  {
    src: new URL('./cutscenes/ch1-shot3.png', import.meta.url).href,
    start: 4.55,
    end: 7.05,
    scale0: 1.13,
    scale1: 1.03,
    dx0: -3,
    dx1: 4,
    dy0: -4,
    dy1: 2,
    glowX: 0.48,
    glowY: 0.42,
    glowColor: '238,118,52',
  },
];

const CH2_SHOTS: readonly FilmShot[] = [
  {
    src: new URL('./cutscenes/ch2-shot1.png', import.meta.url).href,
    start: 0,
    end: 2.3,
    label: '叁 · 刑台',
    scale0: 1.03,
    scale1: 1.12,
    dx0: 6,
    dx1: -6,
    dy0: -4,
    dy1: 4,
    glowX: 0.24,
    glowY: 0.44,
    glowColor: '140,168,196',
  },
  {
    src: new URL('./cutscenes/ch2-shot2.png', import.meta.url).href,
    start: 2.3,
    end: 4.95,
    scale0: 1.04,
    scale1: 1.15,
    dx0: -6,
    dx1: 6,
    dy0: 4,
    dy1: -3,
    glowX: 0.52,
    glowY: 0.54,
    glowColor: '216,52,42',
  },
  {
    src: new URL('./cutscenes/ch2-shot3.png', import.meta.url).href,
    start: 4.95,
    end: 7.5,
    scale0: 1.14,
    scale1: 1.03,
    dx0: 0,
    dx1: 0,
    dy0: -6,
    dy1: 4,
    glowX: 0.5,
    glowY: 0.46,
    glowColor: '232,74,48',
  },
];

export const CHAPTER_FILMS: Readonly<Record<1 | 2, PixelFilmSpec>> = {
  1: {
    levelIndex: 1,
    title: '第二层 · 血账房',
    duration: 7.05,
    particleTone: 'ember',
    shots: CH1_SHOTS,
    lines: [
      { text: '账页烧了一半。小棠欠的血，还未还清。', at: 1.95, end: 4.35, channel: 'enemy' },
      { text: '我伸手按住那页——墨迹还没干。', at: 5.15, end: 6.95, channel: 'player' },
    ],
    cues: [
      { at: 0.06, sfx: 'door' },
      { at: 0.9, sfx: 'lock' },
      { at: 2.15, sfx: 'paper' },
      { at: 4.55, sfx: 'paper' },
      { at: 5.15, sfx: 'thump', shake: 0.36 },
    ],
  },
  2: {
    levelIndex: 2,
    title: '第三层 · 刑台',
    duration: 7.5,
    particleTone: 'ash',
    shots: CH2_SHOTS,
    lines: [
      { text: '名单上，又多了一道补针的刻痕。', at: 2.2, end: 4.65, channel: 'enemy' },
      { text: '最后一行的空槽，是留给你的。', at: 5.15, end: 7.25, channel: 'enemy' },
    ],
    cues: [
      { at: 0.08, sfx: 'thump' },
      { at: 0.65, sfx: 'door' },
      { at: 2.45, sfx: 'spin' },
      { at: 3.25, sfx: 'stitch' },
      { at: 4.35, sfx: 'paper' },
      { at: 5.05, sfx: 'scare', shake: 0.42 },
      { at: 5.35, sfx: 'thump' },
    ],
  },
};

export function chapterFilmFor(levelIndex: number): PixelFilmSpec | null {
  return levelIndex === 1 || levelIndex === 2 ? CHAPTER_FILMS[levelIndex] : null;
}

export function filmLineAt(spec: PixelFilmSpec, t: number): FilmLine | null {
  for (const line of spec.lines) {
    if (t >= line.at && t < line.end) return line;
  }
  return null;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

function fireCueSfx(sound: SoundEngine, sfx: FilmSfxCue): void {
  try {
    switch (sfx) {
      case 'door':
        sound.playIntroDoor();
        break;
      case 'lock':
      case 'stitch':
        sound.playClickEmpty();
        break;
      case 'paper':
        sound.playCardSlide();
        break;
      case 'spin':
        sound.playSpin();
        break;
      case 'thump':
        sound.playPlateDrop();
        break;
      case 'scare':
        sound.playRushScare();
        break;
    }
  } catch {
    /* AudioContext may be unavailable in headless or test environments. */
  }
}

export interface PixelFilmDeps {
  readonly sound: SoundEngine;
  readonly onResumeEngine?: () => void;
  readonly resumeTail?: number;
  readonly onFinish: () => void;
}

/**
 * 高阶暗黑像素电影过场播放器：
 * 固定 480×270 像素网格 + imageSmoothingEnabled=false，
 * 结合 2.5D 景深缓推、像素化火星/灰烬、烛火脉动、卡点音效与电影黑边。
 */
export class PixelFilmPlayer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly spec: PixelFilmSpec;
  private readonly deps: PixelFilmDeps;
  private readonly images: Array<HTMLImageElement | null>;

  private rafId: number | null = null;
  private lastTs: number | null = null;
  private time = 0;
  private running = false;
  private active = false;
  private skipAt: number | null = null;
  private finished = false;
  private resumed = false;
  private readonly firedCues = new Set<number>();
  private shakeUntil = 0;

  constructor(canvas: HTMLCanvasElement, spec: PixelFilmSpec, deps: PixelFilmDeps) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D context unavailable');
    this.ctx = ctx;
    this.spec = spec;
    this.deps = deps;

    canvas.width = FILM_WIDTH;
    canvas.height = FILM_HEIGHT;
    canvas.style.width = 'min(100vw, 177.78vh)';
    canvas.style.height = 'min(100vh, 56.25vw)';
    ctx.imageSmoothingEnabled = false;

    const ImageCtor = canvas.ownerDocument.defaultView?.Image ?? globalThis.Image;
    this.images = spec.shots.map((shot) => {
      if (typeof ImageCtor !== 'function') return null;
      const img = new ImageCtor();
      img.decoding = 'async';
      img.src = shot.src;
      return img;
    });
  }

  now(): number {
    return this.time;
  }

  start(): void {
    if (this.active) return;
    this.active = true;
    this.running = true;
    this.time = 0;
    this.lastTs = null;
    this.skipAt = null;
    this.finished = false;
    this.resumed = false;
    this.firedCues.clear();
    this.shakeUntil = 0;
    this.render(0);
    this.rafId = requestAnimationFrame(this.tick);
  }

  skip(): void {
    if (!this.active || this.finished || this.skipAt !== null) return;
    this.skipAt = this.time;
    this.maybeResumeEngine();
    if (!this.running) {
      this.running = true;
      this.lastTs = null;
      this.rafId = requestAnimationFrame(this.tick);
    }
  }

  dispose(): void {
    this.stop();
  }

  private stop(): void {
    this.running = false;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    this.lastTs = null;
    this.active = false;
  }

  private readonly tick = (ts: number): void => {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(this.tick);
    if (this.lastTs === null) {
      this.lastTs = ts;
      return;
    }
    if (isDocumentBackgrounded()) {
      this.lastTs = null;
      return;
    }
    const raw = (ts - this.lastTs) / 1000;
    this.lastTs = ts;
    this.time += Math.min(0.25, Math.max(0, raw));

    this.triggerCues(this.time);
    this.maybeResumeEngine();

    const endAt =
      this.skipAt !== null
        ? Math.min(this.spec.duration, this.skipAt + SKIP_FADE)
        : this.spec.duration;
    if (this.time >= endAt) {
      this.render(endAt);
      this.finish();
      return;
    }
    this.render(this.time);
  };

  private triggerCues(t: number): void {
    if (this.skipAt !== null) return;
    this.spec.cues.forEach((cue, idx) => {
      if (this.firedCues.has(idx) || t < cue.at) return;
      this.firedCues.add(idx);
      fireCueSfx(this.deps.sound, cue.sfx);
      if (cue.shake) this.shakeUntil = Math.max(this.shakeUntil, t + cue.shake);
    });
  }

  private maybeResumeEngine(): void {
    if (this.resumed || !this.deps.onResumeEngine) return;
    const tail = this.deps.resumeTail ?? FILM_RELOAD_TAIL;
    const threshold = this.spec.duration - tail;
    if (this.skipAt === null && this.time < threshold) return;
    this.resumed = true;
    this.deps.onResumeEngine();
  }

  private finish(): void {
    if (this.finished) return;
    this.finished = true;
    this.maybeResumeEngine();
    this.stop();
    this.deps.onFinish();
  }

  private render(t: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#050404';
    ctx.fillRect(0, 0, FILM_WIDTH, FILM_HEIGHT);

    // 关键拍像素级震颤（按 3px 逻辑像素网格对齐）
    if (t < this.shakeUntil) {
      const ratio = clamp01((this.shakeUntil - t) / 0.4);
      const sx = Math.round((Math.sin(t * 78) * 6 * ratio) / 3) * 3;
      const sy = Math.round((Math.cos(t * 94) * 3 * ratio) / 3) * 3;
      ctx.translate(sx, sy);
    }

    // 渲染当前分镜与切镜黑闪过渡
    this.spec.shots.forEach((shot, index) => {
      if (t < shot.start - 0.02 || t > shot.end + CUT_FADE) return;
      let alpha = 1;
      if (t < shot.start + CUT_FADE) alpha = clamp01((t - shot.start) / CUT_FADE);
      else if (t > shot.end - CUT_FADE) alpha = clamp01((shot.end - t) / CUT_FADE);
      this.drawShot(shot, this.images[index] ?? null, t, alpha);
    });

    // 像素化漂浮火星 / 暗红灰烬粒子（3×3 硬方块，与 160×90 像素网格严格对齐）
    this.drawParticles(t);

    // 复古阶梯式像素暗角框（禁止平滑径向渐变）
    ctx.fillStyle = 'rgba(5,4,6,0.34)';
    ctx.fillRect(0, 18, 12, FILM_HEIGHT - 36);
    ctx.fillRect(FILM_WIDTH - 12, 18, 12, FILM_HEIGHT - 36);
    ctx.fillStyle = 'rgba(5,4,6,0.58)';
    ctx.fillRect(0, 18, 6, FILM_HEIGHT - 36);
    ctx.fillRect(FILM_WIDTH - 6, 18, 6, FILM_HEIGHT - 36);

    // 电影宽银幕黑边
    ctx.fillStyle = '#050406';
    ctx.fillRect(0, 0, FILM_WIDTH, 18);
    ctx.fillRect(0, FILM_HEIGHT - 18, FILM_WIDTH, 18);

    // 首尾与跳过淡入淡出（阶梯式 6 级复古黑幕过渡）
    const fade = this.blackAt(t);
    if (fade > 0) {
      const stepped = Math.round(fade * 6) / 6;
      if (stepped > 0) {
        ctx.fillStyle = `rgba(5,4,6,${stepped})`;
        ctx.fillRect(0, 0, FILM_WIDTH, FILM_HEIGHT);
      }
    }
    ctx.restore();
  }

  private drawShot(shot: FilmShot, img: HTMLImageElement | null, t: number, alpha: number): void {
    if (alpha <= 0) return;
    const ctx = this.ctx;
    const p = smooth(clamp01((t - shot.start) / Math.max(0.01, shot.end - shot.start)));
    const scale = shot.scale0 + (shot.scale1 - shot.scale0) * p;
    // 运镜偏移对齐到 3px 像素网格，保持复古像素硬边缘
    const dx = Math.round((shot.dx0 + (shot.dx1 - shot.dx0) * p + Math.sin(t * 1.5) * 1.5) / 3) * 3;
    const dy = Math.round((shot.dy0 + (shot.dy1 - shot.dy0) * p + Math.cos(t * 1.1) * 1.2) / 3) * 3;

    if (img && img.complete && img.naturalWidth > 0) {
      const dw = Math.round((FILM_WIDTH * scale) / 3) * 3;
      const dh = Math.round((FILM_HEIGHT * scale) / 3) * 3;
      const ox = Math.round(((FILM_WIDTH - dw) / 2 + dx) / 3) * 3;
      const oy = Math.round(((FILM_HEIGHT - dh) / 2 + dy) / 3) * 3;
      ctx.save();
      ctx.globalAlpha = Math.round(alpha * 6) / 6;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, ox, oy, dw, dh);
      ctx.restore();
    }

    // 复古像素烛火/冷光脉冲块（硬边缘离散像素框，无软渐变）
    const pulseOn = Math.sin(t * 11 + shot.start * 3) > 0.35;
    if (pulseOn) {
      const gx = Math.round((FILM_WIDTH * shot.glowX + dx * 0.5) / 3) * 3;
      const gy = Math.round((FILM_HEIGHT * shot.glowY + dy * 0.5) / 3) * 3;
      ctx.save();
      ctx.fillStyle = `rgba(${shot.glowColor},0.06)`;
      ctx.fillRect(gx - 42, gy - 27, 84, 54);
      ctx.fillStyle = `rgba(${shot.glowColor},0.08)`;
      ctx.fillRect(gx - 21, gy - 15, 42, 30);
      ctx.restore();
    }

    // 镜 1 左上章节墨印
    if (shot.label && t < shot.end) {
      const la = alpha * clamp01((t - 0.25) / 0.35) * clamp01((shot.end - 0.15 - t) / 0.35);
      if (la > 0) {
        ctx.save();
        ctx.globalAlpha = Math.round(la * 5) / 5;
        ctx.fillStyle = '#050406';
        ctx.fillRect(21, 27, 72, 21);
        ctx.fillStyle = '#e8dac0';
        ctx.font = 'bold 11px "Noto Serif SC", "Songti SC", serif';
        ctx.fillText(shot.label, 24, 42);
        ctx.fillStyle = '#a81d1c';
        ctx.fillRect(24, 45, 42, 3);
        ctx.restore();
      }
    }
  }

  private drawParticles(t: number): void {
    const ctx = this.ctx;
    const isEmber = this.spec.particleTone === 'ember';
    const count = isEmber ? 22 : 16;
    for (let i = 0; i < count; i += 1) {
      const seed = i * 43.7;
      const speed = isEmber ? 18 + (seed % 22) : 11 + (seed % 14);
      const y =
        Math.round(
          (FILM_HEIGHT - ((t * speed + ((seed * 13) % FILM_HEIGHT)) % (FILM_HEIGHT + 9))) / 3,
        ) * 3;
      const x =
        Math.round((((seed * 19) % FILM_WIDTH) + Math.sin(t * 2.1 + i) * 9) / 3) * 3;
      ctx.fillStyle = isEmber
        ? i % 3 === 0
          ? '#f8d468'
          : '#d45c1c'
        : i % 3 === 0
          ? '#a81d1c'
          : '#637d90';
      ctx.fillRect(x, y, 3, 3);
    }
  }

  private blackAt(t: number): number {
    if (this.skipAt !== null) {
      return clamp01((t - this.skipAt) / SKIP_FADE);
    }
    if (t < FADE_IN) return clamp01(1 - t / FADE_IN);
    const outStart = this.spec.duration - FADE_OUT;
    if (t > outStart) return clamp01((t - outStart) / FADE_OUT);
    return 0;
  }
}
