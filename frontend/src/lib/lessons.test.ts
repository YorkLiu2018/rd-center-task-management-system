import { describe, expect, it } from 'vitest';
import {
  appendLessonTag,
  lessonDomainColor,
  lessonTypeColor,
  lessonTypeTone,
  normalizeLessonTag,
  removeLessonTag,
  toggleLessonTag,
} from './lessons';

describe('lessons helpers', () => {
  it('maps built-in and custom lesson types to tones and stable colors', () => {
    expect(lessonTypeTone('knowledge')).toBe('knowledge');
    expect(lessonTypeTone('experience')).toBe('experience');
    expect(lessonTypeTone('lt_abc123')).toBe('custom');
    expect(lessonTypeColor('knowledge')).toBe('#1b6b63');
    expect(lessonTypeColor('experience')).toBe('#b45309');
    expect(lessonTypeColor('lt_abc123')).toBe(lessonTypeColor('lt_abc123'));
    expect(lessonTypeColor('lt_abc123')).not.toBe('#1b6b63');
    expect(lessonDomainColor(0)).not.toBe(lessonDomainColor(1));
    expect(lessonDomainColor(7)).toBe(lessonDomainColor(0));
  });

  it('normalizes and appends custom tags with validation', () => {
    expect(normalizeLessonTag('  电源\u0007设计  ')).toBe('电源设计');
    expect(appendLessonTag([], '   ')).toEqual({ tags: [], error: 'empty' });
    expect(appendLessonTag([], 'a'.repeat(25)).error).toBe('too_long');
    expect(appendLessonTag(['EMC'], 'emc').error).toBe('duplicate');
    const nine = Array.from({ length: 9 }, (_, i) => `t${i}`);
    expect(appendLessonTag(nine, 'new').tags).toHaveLength(10);
    expect(appendLessonTag([...nine, 't9'], 'overflow').error).toBe('limit');
  });

  it('toggles configured tags case-insensitively and respects the limit', () => {
    expect(toggleLessonTag(['EMC'], 'emc')).toEqual([]);
    expect(toggleLessonTag(['EMC'], 'CAN总线')).toEqual(['EMC', 'CAN总线']);
    const full = Array.from({ length: 10 }, (_, i) => `tag${i}`);
    expect(toggleLessonTag(full, 'extra')).toBe(full);
    expect(removeLessonTag(['EMC', 'CAN总线'], 'emc')).toEqual(['CAN总线']);
  });
});
