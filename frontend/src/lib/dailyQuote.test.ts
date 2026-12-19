import { describe, expect, it } from 'vitest';
import {
  DAILY_QUOTES,
  DAILY_SHORT_QUOTES,
  getDailyQuote,
  getDailyQuoteIndex,
  getDailyShortQuote,
} from './dailyQuote';

describe('登录页每日寄语', () => {
  it('提供 30 条互不重复的寄语', () => {
    expect(DAILY_QUOTES).toHaveLength(30);
    expect(new Set(DAILY_QUOTES).size).toBe(30);
    expect(DAILY_QUOTES.every((quote) => quote.trim().length > 0)).toBe(true);
  });

  it('同一天结果稳定，连续 30 天覆盖全部 30 条且每天不同', () => {
    const start = Date.UTC(2026, 11, 19);
    const seen = new Set<string>();
    let previous = '';
    for (let offset = 0; offset < 30; offset += 1) {
      const date = new Date(start + offset * 86_400_000).toISOString().slice(0, 10);
      const quote = getDailyQuote(date);
      expect(quote).toBe(getDailyQuote(date));
      expect(quote).not.toBe(previous);
      seen.add(quote);
      previous = quote;
    }
    expect(seen.size).toBe(30);
  });

  it('跨月跨年连续日期索引递增，异常输入回退安全文案', () => {
    const dec31 = getDailyQuoteIndex('2026-12-31');
    const jan01 = getDailyQuoteIndex('2027-01-01');
    expect(jan01).toBe((dec31 + 1) % 30);
    expect(DAILY_QUOTES).toContain(getDailyQuote('1999-01-01'));
    expect(DAILY_QUOTES).toContain(getDailyQuote('invalid'));
  });
});

describe('登录页副标题短句', () => {
  it('提供 30 条更简短且互不重复的正能量短句', () => {
    expect(DAILY_SHORT_QUOTES).toHaveLength(30);
    expect(new Set(DAILY_SHORT_QUOTES).size).toBe(30);
    for (const quote of DAILY_SHORT_QUOTES) {
      expect(quote.trim().length).toBeGreaterThan(0);
      expect(quote.length).toBeLessThanOrEqual(20);
    }
  });

  it('连续 30 天每天不重样并覆盖全部短句，同一天结果稳定', () => {
    const start = Date.UTC(2026, 11, 19);
    const seen = new Set<string>();
    let previous = '';
    for (let offset = 0; offset < 30; offset += 1) {
      const date = new Date(start + offset * 86_400_000).toISOString().slice(0, 10);
      const quote = getDailyShortQuote(date);
      expect(quote).toBe(getDailyShortQuote(date));
      expect(quote).not.toBe(previous);
      seen.add(quote);
      previous = quote;
    }
    expect(seen.size).toBe(30);
  });
});
