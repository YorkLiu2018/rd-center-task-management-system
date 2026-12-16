import { afterEach, describe, expect, it } from 'vitest';
import { setRuntimeLocale } from '../i18n';
import {
  addDays,
  buildDefaultLoadRange,
  buildDefaultReportRange,
  buildDefaultSummaryRange,
  buildDefaultTrendRange,
  dueLabel,
  endOfWeek,
  firstDayOfMonth,
  formatBlockedDuration,
  formatHours,
  formatPeriodLabel,
  hourDiffLabel,
  isWorkday,
  loadRangeLimitDays,
  startOfWeek,
  weekdayLabel,
} from './date';

describe('日期工具', () => {
  it('自然周从周一开始、周日结束', () => {
    expect(startOfWeek('2026-12-15')).toBe('2026-12-14');
    expect(endOfWeek('2026-12-15')).toBe('2026-12-20');
    expect(startOfWeek('2026-12-20')).toBe('2026-12-14');
    expect(startOfWeek('2026-12-21')).toBe('2026-12-21');
    expect(weekdayLabel('2026-12-15')).toBe('周二');
  });

  it('日期加减跨月跨年正确', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(firstDayOfMonth('2026-12-15')).toBe('2026-12-01');
  });

  it('工作日判断排除周六周日', () => {
    expect(isWorkday('2026-12-14')).toBe(true);
    expect(isWorkday('2026-12-18')).toBe(true);
    expect(isWorkday('2026-12-19')).toBe(false);
    expect(isWorkday('2026-12-20')).toBe(false);
  });

  it('默认汇总范围：日 14 天、周 8 周、月 6 个月', () => {
    expect(buildDefaultSummaryRange('day', '2026-12-15')).toEqual({ from: '2026-12-02', to: '2026-12-15' });
    expect(buildDefaultSummaryRange('week', '2026-12-15')).toEqual({ from: '2026-10-21', to: '2026-12-15' });
    expect(buildDefaultSummaryRange('month', '2026-12-15')).toEqual({ from: '2026-07-01', to: '2026-12-15' });
  });

  it('趋势默认范围：日 30 天、周 12 周、月 12 个月、年 5 年', () => {
    expect(buildDefaultTrendRange('day', '2026-12-15')).toEqual({ from: '2026-11-16', to: '2026-12-15' });
    expect(buildDefaultTrendRange('week', '2026-12-15')).toEqual({ from: '2026-09-28', to: '2026-12-20' });
    expect(buildDefaultTrendRange('month', '2026-12-15')).toEqual({ from: '2026-01-01', to: '2026-12-15' });
    expect(buildDefaultTrendRange('year', '2026-12-15')).toEqual({ from: '2022-01-01', to: '2026-12-15' });
  });

  it('报表默认范围：日/自由 30 天、月 12 个月、年 5 年', () => {
    expect(buildDefaultReportRange('day', '2026-12-15')).toEqual({ from: '2026-11-16', to: '2026-12-15' });
    expect(buildDefaultReportRange('custom', '2026-12-15')).toEqual({ from: '2026-11-16', to: '2026-12-15' });
    expect(buildDefaultReportRange('month', '2026-12-15')).toEqual({ from: '2026-01-01', to: '2026-12-15' });
    expect(buildDefaultReportRange('year', '2026-12-15')).toEqual({ from: '2022-01-01', to: '2026-12-15' });
  });

  it('周期标签按粒度与界面语言本地化', () => {
    setRuntimeLocale('zh');
    expect(formatPeriodLabel('2026-12-15', '2026-12-15', 'day')).toBe('12月15日');
    expect(formatPeriodLabel('2026-12-14', '2026-12-20', 'week')).toBe('12月14日–12月20日');
    expect(formatPeriodLabel('2026-12-01', '2026-12-31', 'month')).toBe('2026年12月');
    expect(formatPeriodLabel('2026-01-01', '2026-12-31', 'year')).toBe('2026年');
    expect(formatPeriodLabel('2026-12-15', '2026-12-15', 'custom')).toBe('12月15日');

    setRuntimeLocale('en');
    expect(formatPeriodLabel('2026-12-15', '2026-12-15', 'day', 'en')).toBe('Dec 15');
    expect(formatPeriodLabel('2026-12-14', '2026-12-20', 'week', 'en')).toBe('Dec 14 – Dec 20');
    expect(formatPeriodLabel('2026-12-01', '2026-12-31', 'month', 'en')).toBe('Dec 2026');
    expect(formatPeriodLabel('2026-01-01', '2026-12-31', 'year', 'en')).toBe('2026');
    expect(formatPeriodLabel('2026-10-01', '2026-12-31', 'quarter', 'en')).toBe('2026 Q4');
    expect(formatPeriodLabel('2026-10-01', '2026-12-31', 'quarter', 'zh')).toBe('2026年第4季度');
    expect(formatPeriodLabel('2026-12-01', '2026-12-10', 'custom', 'zh')).toBe('12月1日 至 12月10日');
    setRuntimeLocale('zh');
  });

  it('负荷管理默认范围：按日 14 天、按月 6 个月、按季 4 个季度、按年 3 年、任意时段 30 天', () => {
    expect(buildDefaultLoadRange('day', '2026-12-15')).toEqual({ from: '2026-12-02', to: '2026-12-15' });
    expect(buildDefaultLoadRange('month', '2026-12-15')).toEqual({ from: '2026-07-01', to: '2026-12-15' });
    expect(buildDefaultLoadRange('quarter', '2026-12-15')).toEqual({ from: '2026-01-01', to: '2026-12-15' });
    expect(buildDefaultLoadRange('year', '2026-12-15')).toEqual({ from: '2024-01-01', to: '2026-12-15' });
    expect(buildDefaultLoadRange('custom', '2026-12-15')).toEqual({ from: '2026-11-16', to: '2026-12-15' });
    expect(loadRangeLimitDays('year')).toBe(1825);
    expect(loadRangeLimitDays('day')).toBe(366);
    expect(loadRangeLimitDays('quarter')).toBe(366);
  });
});

afterEach(() => {
  setRuntimeLocale('zh');
});

describe('展示格式化', () => {
  it('工时数字保留最多两位小数且不显示多余 0', () => {
    expect(formatHours(8)).toBe('8');
    expect(formatHours(2.5)).toBe('2.5');
    expect(formatHours(2.17)).toBe('2.17');
    expect(formatHours(2.5001)).toBe('2.5');
  });

  it('已阻塞时长按小时/天可读化', () => {
    expect(formatBlockedDuration(null)).toBe('—');
    expect(formatBlockedDuration(0.4)).toBe('不足 1 小时');
    expect(formatBlockedDuration(2.5)).toBe('2.5 小时');
    expect(formatBlockedDuration(24)).toBe('1 天');
    expect(formatBlockedDuration(26.2)).toBe('1 天 2 小时');
  });

  it('截止日期文案区分逾期/今天/明天/未来', () => {
    const today = '2026-12-15';
    expect(dueLabel('2026-12-10', true, today)).toBe('逾期 5 天');
    expect(dueLabel(today, false, today)).toBe('今天到期');
    expect(dueLabel('2026-12-16', false, today)).toBe('明天到期');
    expect(dueLabel('2026-12-18', false, today)).toBe('12月18日截止');
  });

  it('计划与实际差值文案', () => {
    expect(hourDiffLabel(8, 4).text).toBe('还差 4 小时');
    expect(hourDiffLabel(8, 8)).toEqual({ text: '与计划持平', tone: 'ok' });
    expect(hourDiffLabel(8, 9.5)).toEqual({ text: '超出计划 1.5 小时', tone: 'over' });
    expect(hourDiffLabel(0, 0).tone).toBe('neutral');
    expect(hourDiffLabel(0, 2).text).toBe('已投入 2 小时');
  });
});
