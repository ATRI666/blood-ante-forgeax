import type { CameraShot } from './table-camera.ts';
import beatsData from './narrative-beats.json' with { type: 'json' };

/**
 * 原生叙事导演（重建兼容层 `src/narrative/NarrativeDirector.ts` + `src/narrative/script.ts`）。
 *
 * 与兼容层的差异只有承载方式：兼容层用 rAF 推进时钟，原生由场景 Update 系统逐帧推进
 * （`update(delta)`），因此标签页挂起时序列随之冻结；单帧 delta 上限 0.25 秒，与兼容层
 * `NarrativeDirector.tick` 的 `Math.min(0.25, raw)` 一致。
 *
 * 兼容层 `NarrativeBeat.sfx` 未被导演消费（`NarrativeDirector.apply` 全文无 sfx 分支），
 * 因此这里不携带该字段，也不虚构音频接口。
 */

/** 对白通道（兼容层 `narrative/dialogue.ts`） */
export type DialogueChannel = 'player' | 'enemy' | 'sister';

export type NarrativeMode = 'intro' | 'restart' | 't2' | 't3' | 'endingB';

export interface NarrativeGrade {
  readonly fog?: number;
  readonly vignette?: number;
  readonly grain?: number;
  readonly lamp?: number;
  readonly flicker?: number;
  /** 第一人称头部失衡幅度：苏醒时较大，落座后归零 */
  readonly sway?: number;
}

export interface NarrativeBeat {
  readonly at: number;
  readonly shot?: CameraShot;
  readonly shotDuration?: number;
  readonly line?: string;
  readonly lineEnd?: number;
  readonly channel?: DialogueChannel;
  readonly grade?: NarrativeGrade;
  readonly black?: number;
  /** DOM 对焦模糊半径（px），只糊 3D 画面，不糊字幕 */
  readonly focus?: number;
  readonly letterbox?: boolean;
  /** 账页面片滑入 / 滑出（T3） */
  readonly ledger?: boolean;
  /** 逐章压力档位：0 门厅 1 账房 2 刑台 */
  readonly mood?: number;
  readonly action?: 'startGame' | 'headSnap' | 'finish' | 'sutureGlow' | 'reachHand';
  readonly sfx?: 'bossBreath' | 'stitch';
}

export interface NarrativeSubtitle {
  readonly text: string;
  readonly at: number;
  readonly end: number;
  readonly channel: DialogueChannel;
}

export interface NarrativeVisual {
  readonly active: boolean;
  readonly black: number;
  readonly focus: number;
  readonly letterbox: boolean;
  readonly ledger: boolean;
  readonly subtitle: NarrativeSubtitle | null;
  /** 导演时钟（秒）：界面据此推进逐字显示，语义同兼容层 `director.now()` */
  readonly now: number;
  readonly mode: NarrativeMode;
}

export interface NarrativeDeps {
  /** 兼容层 `scene.setShot(shot, beat.shotDuration ?? 1.2)` */
  setShot(shot: CameraShot, seconds: number): void;
  /** 兼容层 `scene.setNarrativeGrade(grade)` */
  setGrade(grade: NarrativeGrade): void;
  /** 兼容层 `scene.resetNarrativeGrade()` */
  resetGrade(): void;
  /** 兼容层 `scene.setChapterMood(levelIndex)` */
  setMood(levelIndex: number): void;
  onVisual(visual: NarrativeVisual): void;
  /** 兼容层 `onGameStart`：入场 → `game.start()`，重开 → `game.restart()` */
  onGameStart(mode: NarrativeMode): void;
  onFinish(mode: NarrativeMode): void;
  /** 兼容层 `triggerHeadSnap` / `triggerSutureGlow` / `triggerReachHand` */
  onAction(action: 'headSnap' | 'sutureGlow' | 'reachHand'): void;
  /** 3D 叙事节拍音效（endingB 呼吸与缝线声） */
  onSfx?(sfx: 'bossBreath' | 'stitch'): void;
}

/** 入场 ≈40s（含 T1）；时间轴与兼容层 `INTRO_BEATS_RAW` 逐条一致 */
const INTRO_BEATS_RAW: readonly NarrativeBeat[] = [
  { at: 0, black: 1, letterbox: true, focus: 16, grade: { fog: 0.06, vignette: 1.2, grain: 0.12, lamp: 0, sway: 1.2 } },
  { at: 1.2, black: 0.65, shot: 'introWake', shotDuration: 2.4 },
  { at: 1.8, black: 0.9 },
  { at: 2.5, black: 0, focus: 10, grade: { lamp: 1, flicker: 3, sway: 1 } },
  { at: 2.8, line: '我睁开眼，手还搁在椅扶手上。', lineEnd: 5.2, channel: 'player' },
  { at: 4.0, focus: 5 },
  { at: 5.5, shot: 'introStain', shotDuration: 2.2, focus: 1.5, grade: { flicker: 1.2, sway: 0.8 } },
  { at: 5.5, line: '门开以后，记忆就断了。', lineEnd: 8.6, channel: 'player' },
  { at: 6.5, focus: 0 },
  { at: 9, shot: 'introPaper', shotDuration: 2.4, grade: { sway: 0.65 } },
  { at: 9, line: '我的契纸……怎么只剩一个「棠」字。', lineEnd: 12.1, channel: 'player' },
  { at: 12.5, shot: 'introDoor', shotDuration: 2.5, grade: { sway: 0.55 } },
  { at: 12.5, line: '门什么时候锁的？外面还有光。', lineEnd: 15.5, channel: 'player' },
  { at: 16, shot: 'introTowel', shotDuration: 2.8, grade: { sway: 0.45 } },
  { at: 20, shot: 'introTable', shotDuration: 3.0, grade: { sway: 0.25 } },
  { at: 23.15, line: '三层，二十一袋血。换担保人，从头还。', lineEnd: 23.95, channel: 'enemy' },
  { at: 24, line: '什么意思？', lineEnd: 25.9, grade: { flicker: 3.2 }, channel: 'player' },
  { at: 26.2, line: '血和名字，都归这张桌子。', lineEnd: 28.6, grade: { flicker: 1.0 }, channel: 'enemy' },
  { at: 29, shot: 'introBoss', shotDuration: 1.8, grade: { sway: 0.12 } },
  { at: 29, line: '这把椅子……小棠坐过？', lineEnd: 31.4, channel: 'player' },
  { at: 31.6, line: '坐过。她的账，还没清。', lineEnd: 33.8, channel: 'enemy' },
  {
    at: 34,
    action: 'startGame',
    shot: 'table',
    shotDuration: 2.0,
    black: 0,
    letterbox: false,
    grade: { fog: 0.042, vignette: 0.85, grain: 0.04, sway: 0 },
  },
  { at: 36.6, action: 'headSnap', line: '牌，发下来了。', lineEnd: 39.5, channel: 'enemy' },
  { at: 40, action: 'finish' },
];

/** restart 迷你入场 ≈4.2s：换一位坐下的客人 */
const RESTART_BEATS_RAW: readonly NarrativeBeat[] = [
  { at: 0, black: 1, letterbox: true, mood: 0, grade: { lamp: 0.15, flicker: 3 } },
  { at: 0.3, line: '血袋换了。椅子，留给下一位。', lineEnd: 3.2, channel: 'enemy' },
  { at: 1.2, grade: { lamp: 1, flicker: 1 } },
  { at: 1.4, action: 'startGame' },
  { at: 3.8, black: 0, letterbox: false },
  { at: 4.2, action: 'finish' },
];

/** T2 ch1→ch2 ≈6.5s：骑 levelClear→supply 窗口 */
const T2_BEATS_RAW: readonly NarrativeBeat[] = [
  { at: 0, black: 0, letterbox: true, grade: { lamp: 0.65, flicker: 1.3 } },
  { at: 0.3, line: '小棠付了七袋。本金没减。', lineEnd: 1.9, channel: 'enemy' },
  { at: 2.1, line: '所以呢？', lineEnd: 3, channel: 'player' },
  { at: 2.6, mood: 1 },
  { at: 3.2, line: '剩下的债，记你名下。', lineEnd: 4.3, channel: 'enemy' },
  { at: 4.2, action: 'headSnap' },
  { at: 4.5, line: '我不换人。账，分三层收。', lineEnd: 6.1, channel: 'enemy' },
  { at: 6.5, action: 'finish', letterbox: false },
];

/** T3 ch2→ch3 ≈7.2s：账页滑入「小棠。已付七袋。」，门缝光随 mood 2 熄灭 */
const T3_BEATS_RAW: readonly NarrativeBeat[] = [
  { at: 0, black: 0, letterbox: true, grade: { lamp: 0.55, flicker: 1.6 } },
  { at: 0.4, ledger: true },
  { at: 0.6, line: '她的七袋，记在这一页。', lineEnd: 1.9, channel: 'enemy' },
  { at: 2.1, line: '人呢？', lineEnd: 2.9, channel: 'player' },
  { at: 2.6, mood: 2 },
  { at: 3.0, line: '没放走。带她去补针。', lineEnd: 4.0, channel: 'enemy' },
  { at: 4.2, action: 'headSnap', line: '补针是什么？', lineEnd: 5.1, channel: 'player' },
  { at: 4.8, ledger: false },
  { at: 5.3, line: '缝起来，就不算逃。', lineEnd: 6.4, channel: 'enemy' },
  { at: 7.2, action: 'finish', letterbox: false },
];

/** 结局 B「团聚·吞噬即重逢」≈7.2s：缝线透光 → 伸手 → 黑屏缝线声；无旁白 */
const ENDING_B_BEATS: readonly NarrativeBeat[] = [
  { at: 0, black: 0, letterbox: true, shot: 'table', shotDuration: 2.8, grade: { lamp: 0.7, vignette: 1.15 } },
  { at: 0.5, action: 'sutureGlow', sfx: 'bossBreath' },
  { at: 2.8, shot: 'endingReach', shotDuration: 2.8, grade: { lamp: 0.55 } },
  { at: 3.4, action: 'reachHand', sfx: 'stitch' },
  { at: 5.6, black: 1, sfx: 'stitch', grade: { lamp: 0 } },
  { at: 7.2, action: 'finish', letterbox: false },
];

type BeatSection = 'intro' | 'restart' | 't2' | 't3';

interface BeatLineEntry {
  readonly at: number;
  readonly lineEnd: number;
  readonly channel: string;
  readonly line: string;
}

const BEAT_LINES = beatsData as unknown as Readonly<Record<BeatSection, readonly BeatLineEntry[]>>;

/** 台词本体以 `narrative-beats.json` 为准（兼容层 `applyBeatLines`），TS 字面量只作结构 / 兜底 */
function applyBeatLines(section: BeatSection, beats: readonly NarrativeBeat[]): readonly NarrativeBeat[] {
  const entries = BEAT_LINES[section];
  let k = 0;
  return beats.map((beat) => {
    if (beat.line === undefined) return beat;
    const entry = entries[k];
    k += 1;
    return entry
      ? { ...beat, at: entry.at, line: entry.line, lineEnd: entry.lineEnd, channel: entry.channel as DialogueChannel }
      : beat;
  });
}

const BEATS_BY_MODE: Readonly<Record<NarrativeMode, readonly NarrativeBeat[]>> = {
  intro: applyBeatLines('intro', INTRO_BEATS_RAW),
  restart: applyBeatLines('restart', RESTART_BEATS_RAW),
  t2: applyBeatLines('t2', T2_BEATS_RAW),
  t3: applyBeatLines('t3', T3_BEATS_RAW),
  endingB: ENDING_B_BEATS,
};

const backgrounded = () => typeof document !== 'undefined' && document.hidden === true;

export function tableNarrative(deps: NarrativeDeps) {
  let beats: readonly NarrativeBeat[] = [];
  let index = 0;
  let time = 0;
  let running = false;
  let mode: NarrativeMode = 'intro';
  let startedGame = false;
  let visual: NarrativeVisual = {
    active: false, black: 0, focus: 0, letterbox: false, ledger: false, subtitle: null, now: 0, mode: 'intro',
  };

  const emit = (next: NarrativeVisual) => {
    visual = next;
    deps.onVisual(next);
  };

  const apply = (beat: NarrativeBeat) => {
    if (beat.shot) deps.setShot(beat.shot, beat.shotDuration ?? 1.2);
    if (beat.grade) deps.setGrade(beat.grade);
    if (beat.mood !== undefined) deps.setMood(beat.mood);
    let next = visual;
    if (beat.black !== undefined) next = { ...next, black: beat.black };
    if (beat.focus !== undefined) next = { ...next, focus: beat.focus };
    if (beat.letterbox !== undefined) next = { ...next, letterbox: beat.letterbox };
    if (beat.ledger !== undefined) next = { ...next, ledger: beat.ledger };
    if (beat.line) {
      next = {
        ...next,
        subtitle: {
          text: beat.line,
          at: time,
          end: beat.lineEnd ?? time + 3,
          channel: beat.channel ?? 'player',
        },
      };
    }
    if (next !== visual) emit({ ...next, now: time, mode });
    if (beat.action === 'startGame') {
      startedGame = true;
      deps.onGameStart(mode);
    }
    if (beat.action === 'headSnap' || beat.action === 'sutureGlow' || beat.action === 'reachHand') {
      deps.onAction(beat.action);
    }
    if (beat.sfx) deps.onSfx?.(beat.sfx);
    if (beat.action === 'finish') {
      running = false;
      deps.resetGrade();
      // 兼容层由 `onFinish` 里的 `setNarrative(null)` 清场；原生由导演直接发一次失活画面
      emit({ ...visual, active: false, subtitle: null, ledger: false, now: time });
      deps.onFinish(mode);
    }
  };

  return {
    get active() {
      return visual.active;
    },
    get running() {
      return running;
    },
    get mode() {
      return mode;
    },
    now: () => time,
    /** 兼容层 `start`：入场 / 重开从全黑起；章节过渡骑在胜利远景上，不能先黑一帧 */
    start(next: NarrativeMode) {
      running = false;
      mode = next;
      beats = BEATS_BY_MODE[next];
      index = 0;
      time = 0;
      startedGame = false;
      running = true;
      const dark = next === 'intro' || next === 'restart';
      emit({ active: true, black: dark ? 1 : 0, focus: 0, letterbox: dark, ledger: false, subtitle: null, now: 0, mode: next });
    },
    stop() {
      running = false;
    },
    pause() {
      if (!running) return;
      running = false;
    },
    resume() {
      if (running || !visual.active) return;
      running = true;
    },
    /** 已读后跳过：入场 / 重开补一次启动，章节过渡只结束剧情并保留引擎进度 */
    skip() {
      if (!visual.active) return;
      if (!startedGame && (mode === 'intro' || mode === 'restart')) deps.onGameStart(mode);
      if (mode === 'intro' || mode === 'restart') deps.setShot('table', 0.65);
      running = false;
      deps.resetGrade();
      emit({ ...visual, active: false, subtitle: null, ledger: false, now: time });
      deps.onFinish(mode);
    },
    /** 逐帧推进（兼容层 `tick`）：按顺序处理所有已到点的分镜，单帧时钟上限 0.25 秒 */
    update(delta: number) {
      if (!running) return;
      if (backgrounded()) return;
      time += Math.min(0.25, Math.max(0, delta));
      while (index < beats.length && beats[index]!.at <= time) {
        apply(beats[index]!);
        index += 1;
        if (!running) return;
      }
      if (visual.subtitle && time >= visual.subtitle.end) {
        emit({ ...visual, subtitle: null, now: time });
      }
    },
    /** 直接结束并清场（场景销毁 / 重开时用，避免残留黑场与字幕） */
    reset() {
      running = false;
      if (!visual.active) return;
      emit({ ...visual, active: false, subtitle: null, ledger: false, now: time });
    },
  };
}
