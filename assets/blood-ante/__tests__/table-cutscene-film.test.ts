import { describe, expect, it, vi } from 'vitest';
import {
  CHAPTER_FILMS,
  FILM_HEIGHT,
  FILM_WIDTH,
  chapterFilmFor,
  filmLineAt,
} from '../table-cutscene-film.ts';

describe('table-cutscene-film (hi-bit pixel chapter cutscenes)', () => {
  it('provides pixel film specs only for chapter 1->2 and chapter 2->3', () => {
    expect(chapterFilmFor(0)).toBeNull();
    expect(chapterFilmFor(3)).toBeNull();
    expect(chapterFilmFor(1)).toBe(CHAPTER_FILMS[1]);
    expect(chapterFilmFor(2)).toBe(CHAPTER_FILMS[2]);
  });

  it('uses a crisp 16:9 hi-bit pixel resolution and continuous 3-shot timelines', () => {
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
  });

  it('resolves active subtitles and cues within duration bounds', () => {
    const ch1 = CHAPTER_FILMS[1];
    expect(filmLineAt(ch1, 0.5)).toBeNull();
    expect(filmLineAt(ch1, 2.5)?.channel).toBe('enemy');
    expect(filmLineAt(ch1, 2.5)?.text).toContain('小棠');
    expect(filmLineAt(ch1, 5.6)?.channel).toBe('player');

    const ch2 = CHAPTER_FILMS[2];
    expect(filmLineAt(ch2, 3.0)?.channel).toBe('enemy');
    expect(filmLineAt(ch2, 6.0)?.text).toContain('空槽');

    for (const spec of [ch1, ch2]) {
      for (const cue of spec.cues) {
        expect(cue.at).toBeGreaterThanOrEqual(0);
        expect(cue.at).toBeLessThan(spec.duration);
      }
    }
  });
});
