import type { SoundEngine } from './original/audio/SoundEngine.ts';
import { isDocumentBackgrounded } from './original/browserVisibility.ts';
import {
  TYPE_CHAR_MS,
  TYPE_PAUSE_CHARS,
  TYPE_PAUSE_MS,
  type DialogueChannel,
} from './original/narrative/dialogue.ts';

/** 16:9 高阶暗黑像素画幅（480×270，对应 160×90 原生像素网格 3× 整数放大） */
export const FILM_WIDTH = 480;
export const FILM_HEIGHT = 270;
const GRID_W = 160;
const GRID_H = 90;
const PIXEL_SCALE = 3;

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
  readonly glowX: number;
  readonly glowY: number;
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
  readonly shake?: number;
}

export interface FilmSpriteSheet {
  readonly src: string;
  readonly frameWidth: number;
  readonly frameHeight: number;
  readonly cols: number;
  readonly rows: number;
  readonly frameCount: number;
  readonly fps: number;
}

export interface PixelFilmSpec {
  readonly levelIndex: 1 | 2 | 'win' | 'lose';
  readonly title: string;
  readonly duration: number;
  readonly skippable?: boolean;
  readonly particleTone: 'ember' | 'ash' | 'gold' | 'cold';
  readonly shots: readonly FilmShot[];
  /** 若指定则播放 Blender 原生 240×135 像素渲染导出的轻量化雪碧图帧序列 */
  readonly spriteSheet?: FilmSpriteSheet;
  readonly sceneLabel?: string;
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

export const ENDING_FILMS: Readonly<Record<'win' | 'lose', PixelFilmSpec>> = {
  win: {
    levelIndex: 'win',
    title: '赎契',
    duration: 8.5,
    skippable: false,
    particleTone: 'gold',
    shots: [],
    spriteSheet: {
      src: new URL('./cutscenes/ending-win-sheet.png', import.meta.url).href,
      frameWidth: 240,
      frameHeight: 135,
      cols: 8,
      rows: 9,
      frameCount: 68,
      fps: 8,
    },
    sceneLabel: '终 · 赎契',
    lines: [
      { text: '哥？', at: 1.6, end: 2.29, channel: 'sister' },
      { text: '小棠……我在。', at: 2.6, end: 3.925, channel: 'player' },
      { text: '找到我的名字...', at: 3.945, end: 4.84, channel: 'sister' },
      { text: '找到了，我马上救你出来！', at: 5.6, end: 7.02, channel: 'player' },
      { text: '呜呜呜...我们回家', at: 7.04, end: 7.99, channel: 'sister' },
    ],
    cues: [
      { at: 0.05, sfx: 'thump' },
      { at: 0.9, sfx: 'stitch' },
      { at: 2.6, sfx: 'paper' },
      { at: 3.35, sfx: 'stitch', shake: 0.16 },
      { at: 4.2, sfx: 'door', shake: 0.22 },
      { at: 5.6, sfx: 'thump' },
      { at: 7.0, sfx: 'stitch' },
    ],
  },
  lose: {
    levelIndex: 'lose',
    title: '归档',
    duration: 7.0,
    skippable: true,
    particleTone: 'cold',
    shots: [],
    spriteSheet: {
      src: new URL('./cutscenes/ending-lose-sheet.png', import.meta.url).href,
      frameWidth: 240,
      frameHeight: 135,
      cols: 8,
      rows: 7,
      frameCount: 56,
      fps: 8,
    },
    sceneLabel: '终 · 归档',
    lines: [
      { text: '轮到你了。', at: 1.4, end: 2.255, channel: 'enemy' },
      { text: '小棠……', at: 2.8, end: 3.78, channel: 'player' },
      { text: '不要挣扎。马上就不疼了。', at: 3.8, end: 5.22, channel: 'enemy' },
      { text: '名单还很长呢，下一位似乎也来了。', at: 5.3, end: 6.94, channel: 'enemy' },
    ],
    cues: [
      { at: 0.05, sfx: 'thump', shake: 0.32 },
      { at: 1.6, sfx: 'stitch' },
      { at: 2.5, sfx: 'stitch', shake: 0.28 },
      { at: 3.8, sfx: 'paper' },
      { at: 4.9, sfx: 'stitch', shake: 0.14 },
      { at: 5.3, sfx: 'stitch', shake: 0.14 },
      { at: 5.68, sfx: 'stitch', shake: 0.18 },
      { at: 6.0, sfx: 'spin' },
    ],
  },
};

export function chapterFilmFor(levelIndex: number): PixelFilmSpec | null {
  return levelIndex === 1 || levelIndex === 2 ? CHAPTER_FILMS[levelIndex] : null;
}

export function endingFilmFor(win: boolean): PixelFilmSpec {
  return win ? ENDING_FILMS.win : ENDING_FILMS.lose;
}

export function filmLineAt(spec: PixelFilmSpec, t: number): FilmLine | null {
  const lines = spec.lines;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    if (t >= line.at && t < line.end) return line;
  }
  return null;
}

/** 预编译字幕打字机时间前缀和表（O(L) 构造，逐帧推进摊还 O(1)） */
export interface CompiledLine {
  readonly line: FilmLine;
  /** 每个字符应当出现的累计毫秒数 */
  readonly timesMs: Uint16Array;
  /** 每个代码点结束后的 UTF-16 slice 索引 */
  readonly sliceEnds: Uint16Array;
}

export function compileFilmLines(lines: readonly FilmLine[]): CompiledLine[] {
  const out: CompiledLine[] = new Array(lines.length);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    const times: number[] = [];
    const ends: number[] = [];
    let accMs = 0;
    let utf16 = 0;
    for (const ch of line.text) {
      times.push(accMs);
      utf16 += ch.length;
      ends.push(utf16);
      accMs += TYPE_CHAR_MS + (TYPE_PAUSE_CHARS.includes(ch) ? TYPE_PAUSE_MS : 0);
    }
    out[i] = {
      line,
      timesMs: Uint16Array.from(times),
      sliceEnds: Uint16Array.from(ends),
    };
  }
  return out;
}

/**
 * 粒子 SoA（Structure of Arrays）按颜色分桶布局：
 * [0..split) 为主色桶，[split..count) 为辅色桶，每帧只需切换 2 次 fillStyle。
 */
interface ParticleBuckets {
  readonly count: number;
  readonly split: number;
  readonly colorA: string;
  readonly colorB: string;
  readonly x0: Float32Array;
  readonly y0: Float32Array;
  readonly speed: Float32Array;
  readonly phase: Float32Array;
}

function createParticleBuckets(tone: PixelFilmSpec['particleTone']): ParticleBuckets {
  const isWarm = tone === 'ember' || tone === 'gold';
  const count = isWarm ? 22 : 16;
  const x0 = new Float32Array(count);
  const y0 = new Float32Array(count);
  const speed = new Float32Array(count);
  const phase = new Float32Array(count);

  // 先放主色桶 (i % 3 === 0)，再放辅色桶，消除渲染循环内颜色分支
  let cursor = 0;
  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i < count; i += 1) {
      if ((i % 3 === 0) !== (pass === 0)) continue;
      const seed = i * 43.7;
      x0[cursor] = ((seed * 19) % FILM_WIDTH) / PIXEL_SCALE;
      y0[cursor] = ((seed * 13) % FILM_HEIGHT) / PIXEL_SCALE;
      speed[cursor] = (isWarm ? 16 + (seed % 20) : 10 + (seed % 14)) / PIXEL_SCALE;
      phase[cursor] = i;
      cursor += 1;
    }
  }
  const split = Math.ceil(count / 3);
  const colorA =
    tone === 'gold' ? '#f8d468' : tone === 'ember' ? '#f8d468' : tone === 'cold' ? '#b6ccd8' : '#a81d1c';
  const colorB =
    tone === 'gold' ? '#f09428' : tone === 'ember' ? '#d45c1c' : tone === 'cold' ? '#637d90' : '#637d90';
  return {
    count,
    split,
    colorA,
    colorB,
    x0,
    y0,
    speed,
    phase,
  };
}

/** 6 级复古黑幕颜色查表，避免每帧拼接 rgba 字符串 */
const STEPPED_BLACK: readonly string[] = [
  '',
  'rgba(5,4,6,0.167)',
  'rgba(5,4,6,0.333)',
  'rgba(5,4,6,0.5)',
  'rgba(5,4,6,0.667)',
  'rgba(5,4,6,0.833)',
  '#050406',
];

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
  /** 仅当字幕出现、消失、换行或新打出一个字符时才触发，彻底消除冗余 DOM 写入 */
  readonly onSubtitle?: (speaker: DialogueChannel | null, text: string) => void;
  readonly onFinish: () => void;
}

/**
 * 复古像素电影过场播放器：
 * - 单一 rAF 时钟驱动渲染与字幕差量回调；
 * - 全程单调游标（cueCursor / shotCursor / lineCursor / charCursor），O(1) 摊还复杂度；
 * - SoA 粒子分桶批处理（每帧仅 2 次 fillStyle），零热路径对象/闭包分配。
 */
export class PixelFilmPlayer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly spec: PixelFilmSpec;
  private readonly deps: PixelFilmDeps;
  private readonly images: Array<HTMLImageElement | null>;
  private readonly sheetImage: HTMLImageElement | null;
  private readonly compiledLines: readonly CompiledLine[];
  private readonly particles: ParticleBuckets;

  private rafId: number | null = null;
  private lastTs: number | null = null;
  private time = 0;
  private running = false;
  private active = false;
  private skipAt: number | null = null;
  private finished = false;
  private resumed = false;

  // 单调递增游标（O(1) 摊还，零 Set 分配）
  private cueCursor = 0;
  private shotCursor = 0;
  private lineCursor = 0;
  private activeLineIdx = -1;
  private charCursor = 0;
  private shakeUntil = 0;
  private readonly onVisibilityChange = (): void => {
    if (!this.active || this.finished) return;
    if (isDocumentBackgrounded()) {
      // 后台标签页彻底停帧，0 rAF 回调
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      this.lastTs = null;
    } else if (this.running && this.rafId === null) {
      this.lastTs = null;
      this.rafId = requestAnimationFrame(this.tick);
    }
  };

  constructor(canvas: HTMLCanvasElement, spec: PixelFilmSpec, deps: PixelFilmDeps) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D context unavailable');
    this.ctx = ctx;
    this.spec = spec;
    this.deps = deps;
    this.compiledLines = compileFilmLines(spec.lines);
    this.particles = createParticleBuckets(spec.particleTone);

    canvas.width = FILM_WIDTH;
    canvas.height = FILM_HEIGHT;
    canvas.style.width = 'min(100vw, 177.78vh)';
    canvas.style.height = 'min(100vh, 56.25vw)';
    ctx.imageSmoothingEnabled = false;
    ctx.font = 'bold 11px "Noto Serif SC", "Songti SC", serif';

    const ImageCtor = canvas.ownerDocument.defaultView?.Image ?? globalThis.Image;
    if (spec.spriteSheet && typeof ImageCtor === 'function') {
      const sheetImg = new ImageCtor();
      sheetImg.decoding = 'async';
      sheetImg.src = spec.spriteSheet.src;
      if (typeof sheetImg.decode === 'function') {
        void sheetImg.decode().catch(() => {
          /* ignore decode error */
        });
      }
      this.sheetImage = sheetImg;
    } else {
      this.sheetImage = null;
    }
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
    this.cueCursor = 0;
    this.shotCursor = 0;
    this.lineCursor = 0;
    this.activeLineIdx = -1;
    this.charCursor = 0;
    this.shakeUntil = 0;
    this.deps.onSubtitle?.(null, '');
    this.canvas.ownerDocument.addEventListener('visibilitychange', this.onVisibilityChange);
    this.render(0);
    if (!isDocumentBackgrounded()) {
      this.rafId = requestAnimationFrame(this.tick);
    }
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
    this.canvas.ownerDocument.removeEventListener('visibilitychange', this.onVisibilityChange);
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
    this.time += raw > 0.25 ? 0.25 : raw < 0 ? 0 : raw;

    this.advanceCues(this.time);
    this.advanceSubtitle(this.time);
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

  /** O(1) 摊还：仅推进尚未触发的音效节拍 */
  private advanceCues(t: number): void {
    if (this.skipAt !== null) return;
    const cues = this.spec.cues;
    while (this.cueCursor < cues.length && t >= cues[this.cueCursor]!.at) {
      const cue = cues[this.cueCursor]!;
      this.cueCursor += 1;
      fireCueSfx(this.deps.sound, cue.sfx);
      if (cue.shake) {
        const until = t + cue.shake;
        if (until > this.shakeUntil) this.shakeUntil = until;
      }
    }
  }

  /** O(1) 摊还：差量推进字幕，无新字符时不触发任何 DOM 操作 */
  private advanceSubtitle(t: number): void {
    const onSub = this.deps.onSubtitle;
    if (!onSub) return;
    const list = this.compiledLines;
    while (this.lineCursor < list.length && t >= list[this.lineCursor]!.line.end) {
      this.lineCursor += 1;
    }
    const cur = this.lineCursor < list.length ? list[this.lineCursor]! : null;
    if (!cur || t < cur.line.at) {
      if (this.activeLineIdx !== -1) {
        this.activeLineIdx = -1;
        this.charCursor = 0;
        onSub(null, '');
      }
      return;
    }
    if (this.activeLineIdx !== this.lineCursor) {
      this.activeLineIdx = this.lineCursor;
      this.charCursor = 0;
    }
    const elapsedMs = (t - cur.line.at) * 1000;
    const times = cur.timesMs;
    const prev = this.charCursor;
    while (this.charCursor < times.length && elapsedMs >= times[this.charCursor]!) {
      this.charCursor += 1;
    }
    if (this.charCursor !== prev) {
      const endSlice = this.charCursor > 0 ? cur.sliceEnds[this.charCursor - 1]! : 0;
      onSub(cur.line.channel, cur.line.text.slice(0, endSlice));
    }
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
    let sx = 0;
    let sy = 0;
    if (t < this.shakeUntil) {
      const ratio = clamp01((this.shakeUntil - t) / 0.4);
      sx = (((Math.sin(t * 78) * 2 * ratio) | 0) * PIXEL_SCALE);
      sy = (((Math.cos(t * 94) * ratio) | 0) * PIXEL_SCALE);
    }

    ctx.globalAlpha = 1;
    ctx.fillStyle = '#050406';
    ctx.fillRect(0, 0, FILM_WIDTH, FILM_HEIGHT);

    if (sx !== 0 || sy !== 0) ctx.translate(sx, sy);

    const sheet = this.spec.spriteSheet;
    if (sheet) {
      const img = this.sheetImage;
      if (img && img.complete && img.naturalWidth > 0) {
        let frameIdx = (t * sheet.fps) | 0;
        if (frameIdx < 0) frameIdx = 0;
        else if (frameIdx >= sheet.frameCount) frameIdx = sheet.frameCount - 1;
        const col = frameIdx % sheet.cols;
        const row = (frameIdx / sheet.cols) | 0;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(
          img,
          col * sheet.frameWidth,
          row * sheet.frameHeight,
          sheet.frameWidth,
          sheet.frameHeight,
          0,
          0,
          FILM_WIDTH,
          FILM_HEIGHT,
        );
      }
      if (this.spec.sceneLabel && t >= 0.25 && t < 2.25) {
        const la = clamp01((t - 0.25) / 0.35) * clamp01((2.25 - t) / 0.35);
        if (la > 0) {
          ctx.globalAlpha = Math.round(la * 5) / 5;
          ctx.fillStyle = '#050406';
          ctx.fillRect(21, 27, 74, 21);
          ctx.fillStyle = '#e8dac0';
          ctx.fillText(this.spec.sceneLabel, 24, 42);
          ctx.fillStyle = '#a81d1c';
          ctx.fillRect(24, 45, 42, 3);
          ctx.globalAlpha = 1;
        }
      }
    } else {
      // O(1) 摊还：仅推进并绘制当前活跃分镜（及切镜重叠的下一分镜）
      const shots = this.spec.shots;
      while (this.shotCursor < shots.length - 1 && t > shots[this.shotCursor]!.end + CUT_FADE) {
        this.shotCursor += 1;
      }
      const maxShot = this.shotCursor + 1 < shots.length ? this.shotCursor + 1 : this.shotCursor;
      for (let i = this.shotCursor; i <= maxShot; i += 1) {
        const shot = shots[i]!;
        if (t < shot.start - 0.02 || t > shot.end + CUT_FADE) continue;
        let alpha = 1;
        if (t < shot.start + CUT_FADE) alpha = clamp01((t - shot.start) / CUT_FADE);
        else if (t > shot.end - CUT_FADE) alpha = clamp01((shot.end - t) / CUT_FADE);
        this.drawShot(shot, this.images[i] ?? null, t, alpha);
      }

      ctx.globalAlpha = 1;
      this.drawParticles(t);
    }

    if (sx !== 0 || sy !== 0) ctx.translate(-sx, -sy);

    // 复古阶梯式像素暗角框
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

    // 阶梯式 6 级复古黑幕淡入淡出（静态颜色查表）
    const fade = this.blackAt(t);
    if (fade > 0) {
      const idx = Math.round(fade * 6);
      if (idx > 0) {
        ctx.fillStyle = STEPPED_BLACK[idx]!;
        ctx.fillRect(0, 0, FILM_WIDTH, FILM_HEIGHT);
      }
    }
  }

  private drawShot(shot: FilmShot, img: HTMLImageElement | null, t: number, alpha: number): void {
    if (alpha <= 0) return;
    const ctx = this.ctx;
    const dur = shot.end - shot.start;
    const p = smooth(clamp01((t - shot.start) / (dur > 0.01 ? dur : 0.01)));
    const scale = shot.scale0 + (shot.scale1 - shot.scale0) * p;
    const dx = (((shot.dx0 + (shot.dx1 - shot.dx0) * p + Math.sin(t * 1.5) * 1.5) / PIXEL_SCALE) | 0) * PIXEL_SCALE;
    const dy = (((shot.dy0 + (shot.dy1 - shot.dy0) * p + Math.cos(t * 1.1) * 1.2) / PIXEL_SCALE) | 0) * PIXEL_SCALE;

    if (img && img.complete && img.naturalWidth > 0) {
      const dw = ((GRID_W * scale) | 0) * PIXEL_SCALE;
      const dh = ((GRID_H * scale) | 0) * PIXEL_SCALE;
      const ox = ((((FILM_WIDTH - dw) * 0.5 + dx) / PIXEL_SCALE) | 0) * PIXEL_SCALE;
      const oy = ((((FILM_HEIGHT - dh) * 0.5 + dy) / PIXEL_SCALE) | 0) * PIXEL_SCALE;
      ctx.globalAlpha = Math.round(alpha * 6) / 6;
      ctx.drawImage(img, ox, oy, dw, dh);
    }

    if (shot.label && t < shot.end) {
      const la = alpha * clamp01((t - 0.25) / 0.35) * clamp01((shot.end - 0.15 - t) / 0.35);
      if (la > 0) {
        ctx.globalAlpha = Math.round(la * 5) / 5;
        ctx.fillStyle = '#050406';
        ctx.fillRect(21, 27, 72, 21);
        ctx.fillStyle = '#e8dac0';
        ctx.fillText(shot.label, 24, 42);
        ctx.fillStyle = '#a81d1c';
        ctx.fillRect(24, 45, 42, 3);
      }
    }
  }

  /** 按颜色分桶批处理：每帧仅切 2 次 fillStyle，全部在 160×90 网格上整数运算 */
  private drawParticles(t: number): void {
    const ctx = this.ctx;
    const pb = this.particles;
    const { x0, y0, speed, phase, split, count } = pb;
    const wrapH = GRID_H + 3;
    const t21 = t * 2.1;

    ctx.fillStyle = pb.colorA;
    for (let i = 0; i < split; i += 1) {
      const gy = (GRID_H - ((t * speed[i]! + y0[i]!) % wrapH)) | 0;
      const gx = (x0[i]! + Math.sin(t21 + phase[i]!) * 3) | 0;
      ctx.fillRect(gx * PIXEL_SCALE, gy * PIXEL_SCALE, PIXEL_SCALE, PIXEL_SCALE);
    }

    ctx.fillStyle = pb.colorB;
    for (let i = split; i < count; i += 1) {
      const gy = (GRID_H - ((t * speed[i]! + y0[i]!) % wrapH)) | 0;
      const gx = (x0[i]! + Math.sin(t21 + phase[i]!) * 3) | 0;
      ctx.fillRect(gx * PIXEL_SCALE, gy * PIXEL_SCALE, PIXEL_SCALE, PIXEL_SCALE);
    }
  }

  private blackAt(t: number): number {
    if (this.skipAt !== null) {
      return clamp01((t - this.skipAt) / SKIP_FADE);
    }
    // Blender 渲染雪碧图已内置原生像素级淡入、熄灯与暗场收束，不再二次叠黑
    if (this.spec.spriteSheet) {
      return 0;
    }
    if (t < FADE_IN) return clamp01(1 - t / FADE_IN);
    const outStart = this.spec.duration - FADE_OUT;
    if (t > outStart) return clamp01((t - outStart) / FADE_OUT);
    return 0;
  }
}
