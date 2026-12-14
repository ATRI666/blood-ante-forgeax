import { existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  CHAPTER_FILMS,
  ENDING_FILMS,
  FILM_HEIGHT,
  FILM_WIDTH,
  chapterFilmFor,
  compileFilmLines,
  endingFilmFor,
  filmLineAt,
} from '../table-cutscene-film.ts';

describe('table-cutscene-film (hi-bit pixel chapter & Blender pixel sprite-sheet endings)', () => {
  it('provides pixel film specs for chapter 1->2, chapter 2->3, win and lose endings', () => {
    expect(chapterFilmFor(0)).toBeNull();
    expect(chapterFilmFor(3)).toBeNull();
    expect(chapterFilmFor(1)).toBe(CHAPTER_FILMS[1]);
    expect(chapterFilmFor(2)).toBe(CHAPTER_FILMS[2]);
    expect(endingFilmFor(true)).toBe(ENDING_FILMS.win);
    expect(endingFilmFor(false)).toBe(ENDING_FILMS.lose);
  });

  it('keeps crisp 480x270 canvas, 3-shot chapter films, and compact Blender 240x135 sprite-sheet endings', () => {
    expect(FILM_WIDTH).toBe(480);
    expect(FILM_HEIGHT).toBe(270);

    for (const spec of [CHAPTER_FILMS[1], CHAPTER_FILMS[2]]) {
      expect(spec.shots).toHaveLength(3);
      expect(spec.shots[0]!.start).toBe(0);
      expect(spec.shots[spec.shots.length - 1]!.end).toBeCloseTo(spec.duration, 2);
      for (let i = 1; i < spec.shots.length; i += 1) {
        expect(spec.shots[i]!.start).toBeCloseTo(spec.shots[i - 1]!.end, 2);
      }
      for (const shot of spec.shots) {
        expect(shot.src).toMatch(/ch[12]-shot[123]\.png/);
      }
    }

    for (const [id, spec] of [
      ['win', ENDING_FILMS.win],
      ['lose', ENDING_FILMS.lose],
    ] as const) {
      expect(spec.shots).toHaveLength(0);
      const sheet = spec.spriteSheet;
      expect(sheet).toBeDefined();
      expect(sheet!.frameWidth * 2).toBe(FILM_WIDTH);
      expect(sheet!.frameHeight * 2).toBe(FILM_HEIGHT);
      expect(sheet!.cols * sheet!.rows).toBeGreaterThanOrEqual(sheet!.frameCount);
      expect(sheet!.frameCount / sheet!.fps).toBeCloseTo(spec.duration, 2);
      expect(sheet!.src).toMatch(new RegExp(`ending-${id}-sheet\\.png$`));

      const diskPath = fileURLToPath(sheet!.src);
      expect(existsSync(diskPath)).toBe(true);
      const bytes = statSync(diskPath).size;
      expect(bytes).toBeGreaterThan(20_000);
      expect(bytes).toBeLessThan(600_000);
    }
  });

  it('enforces original ending skip rules and subtitle / cue timing bounds', () => {
    expect(ENDING_FILMS.win.skippable).toBe(false);
    expect(ENDING_FILMS.lose.skippable).toBe(true);

    const win = ENDING_FILMS.win;
    expect(filmLineAt(win, 1.8)?.channel).toBe('sister');
    expect(filmLineAt(win, 1.8)?.text).toBe('哥？');
    expect(filmLineAt(win, 3.0)?.channel).toBe('player');
    expect(filmLineAt(win, 7.5)?.text).toContain('回家');

    const lose = ENDING_FILMS.lose;
    expect(filmLineAt(lose, 1.8)?.channel).toBe('enemy');
    expect(filmLineAt(lose, 1.8)?.text).toBe('轮到你了。');
    expect(filmLineAt(lose, 3.2)?.channel).toBe('player');
    expect(filmLineAt(lose, 6.0)?.text).toContain('下一位');

    for (const spec of [CHAPTER_FILMS[1], CHAPTER_FILMS[2], win, lose]) {
      const compiled = compileFilmLines(spec.lines);
      expect(compiled).toHaveLength(spec.lines.length);
      for (const item of compiled) {
        expect(item.timesMs.length).toBeGreaterThan(0);
        expect(item.sliceEnds[item.sliceEnds.length - 1]).toBe(item.line.text.length);
      }
      for (const cue of spec.cues) {
        expect(cue.at).toBeGreaterThanOrEqual(0);
        expect(cue.at).toBeLessThan(spec.duration);
      }
    }
  });
});
