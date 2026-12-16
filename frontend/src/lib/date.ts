import type { Granularity, LoadGranularity, ReportGranularity, TrendGranularity } from '../api/types';
import { getRuntimeLocale, translate, type Locale } from '../i18n';

const pad = (value: number) => String(value).padStart(2, '0');
const WEEKDAYS_ZH = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 解析 yyyy-MM-dd 为本地零点 Date，避免 new Date('yyyy-MM-dd') 的 UTC 偏移问题。 */
export function parseDateStr(dateStr: string): Date {
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

export function toDateStr(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function todayStr(): string {
  return toDateStr(new Date());
}

export function addDays(dateStr: string, days: number): string {
  const date = parseDateStr(dateStr);
  date.setDate(date.getDate() + days);
  return toDateStr(date);
}

export function daysBetween(fromDate: string, toDate: string): number {
  const [fy, fm, fd] = fromDate.split('-').map(Number);
  const [ty, tm, td] = toDate.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
}

export function startOfWeek(dateStr: string): string {
  const date = parseDateStr(dateStr);
  const offset = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - offset);
  return toDateStr(date);
}

export function endOfWeek(dateStr: string): string {
  return addDays(startOfWeek(dateStr), 6);
}

export function isWorkday(dateStr: string): boolean {
  const day = parseDateStr(dateStr).getDay();
  return day !== 0 && day !== 6;
}

export function weekdayLabel(dateStr: string): string {
  const day = parseDateStr(dateStr).getDay();
  return getRuntimeLocale() === 'en' ? WEEKDAYS_EN[day] : WEEKDAYS_ZH[day];
}

export function formatDateCN(dateStr: string, options: { year?: boolean; weekday?: boolean } = {}): string {
  const date = parseDateStr(dateStr);
  if (getRuntimeLocale() === 'en') {
    let text = `${MONTHS_EN[date.getMonth()]} ${date.getDate()}`;
    if (options.year) text += `, ${date.getFullYear()}`;
    if (options.weekday) text = `${WEEKDAYS_EN[date.getDay()]}, ${text}`;
    return text;
  }
  let text = `${options.year ? `${date.getFullYear()}年` : ''}${date.getMonth() + 1}月${date.getDate()}日`;
  if (options.weekday) text += ` ${WEEKDAYS_ZH[date.getDay()]}`;
  return text;
}

export function formatShortDate(dateStr: string, locale: Locale = getRuntimeLocale()): string {
  const date = parseDateStr(dateStr);
  return locale === 'en' ? `${MONTHS_EN[date.getMonth()]} ${date.getDate()}` : `${date.getMonth() + 1}月${date.getDate()}日`;
}

/** 按粒度把周期起止日期格式化成图表 / 表格标签（跟随当前界面语言）。 */
export function formatPeriodLabel(
  startDate: string,
  endDate: string,
  granularity: Granularity | TrendGranularity | ReportGranularity | LoadGranularity,
  locale: Locale = getRuntimeLocale(),
): string {
  const start = parseDateStr(startDate);
  if (granularity === 'day' || granularity === 'custom') {
    if (granularity === 'custom' && startDate !== endDate) {
      return locale === 'en'
        ? `${formatShortDate(startDate, 'en')} – ${formatShortDate(endDate, 'en')}`
        : `${formatShortDate(startDate, 'zh')} 至 ${formatShortDate(endDate, 'zh')}`;
    }
    return formatShortDate(startDate, locale);
  }
  if (granularity === 'quarter') {
    const quarter = Math.floor(start.getMonth() / 3) + 1;
    return locale === 'en' ? `${start.getFullYear()} Q${quarter}` : `${start.getFullYear()}年第${quarter}季度`;
  }
  if (granularity === 'week') {
    return locale === 'en'
      ? `${formatShortDate(startDate, 'en')} – ${formatShortDate(endDate, 'en')}`
      : `${formatShortDate(startDate, 'zh')}–${formatShortDate(endDate, 'zh')}`;
  }
  if (granularity === 'month') {
    return locale === 'en'
      ? `${MONTHS_EN[start.getMonth()]} ${start.getFullYear()}`
      : `${start.getFullYear()}年${start.getMonth() + 1}月`;
  }
  return locale === 'en' ? `${start.getFullYear()}` : `${start.getFullYear()}年`;
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  if (getRuntimeLocale() === 'en') {
    return `${MONTHS_EN[date.getMonth()]} ${date.getDate()}, ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }
  return `${date.getMonth() + 1}月${date.getDate()}日 ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function formatHours(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(Number(value.toFixed(2)));
}

export function formatBlockedDuration(hours: number | null | undefined): string {
  if (hours == null) return '—';
  if (hours < 1) return translate('不足 1 小时');
  if (hours < 24) return translate('{hours} 小时', { hours: formatHours(hours) });
  const days = Math.floor(hours / 24);
  const rem = Math.floor(hours % 24);
  return rem > 0
    ? translate('{days} 天 {hours} 小时', { days, hours: rem })
    : translate('{days} 天', { days });
}

export function dueLabel(dueDate: string, overdue: boolean, today = todayStr()): string {
  if (overdue) {
    const late = daysBetween(dueDate, today);
    return late > 0 ? translate('逾期 {days} 天', { days: late }) : translate('已逾期');
  }
  if (dueDate === today) return translate('今天到期');
  if (dueDate === addDays(today, 1)) return translate('明天到期');
  return translate('{date}截止', { date: formatShortDate(dueDate) });
}

export function firstDayOfMonth(dateStr: string): string {
  const date = parseDateStr(dateStr);
  return toDateStr(new Date(date.getFullYear(), date.getMonth(), 1));
}

export function buildDefaultSummaryRange(
  granularity: Granularity,
  today: string = todayStr(),
): { from: string; to: string } {
  if (granularity === 'day') return { from: addDays(today, -13), to: today };
  if (granularity === 'week') return { from: addDays(today, -55), to: today };
  const date = parseDateStr(today);
  return { from: toDateStr(new Date(date.getFullYear(), date.getMonth() - 5, 1)), to: today };
}

/** 敏捷看板个人趋势默认范围：日 30 天 / 周 12 周 / 月 12 个月 / 年 5 年。 */
export function buildDefaultTrendRange(
  granularity: TrendGranularity,
  today: string = todayStr(),
): { from: string; to: string } {
  const date = parseDateStr(today);
  if (granularity === 'day') return { from: addDays(today, -29), to: today };
  if (granularity === 'week') return { from: addDays(startOfWeek(today), -7 * 11), to: endOfWeek(today) };
  if (granularity === 'month') return { from: toDateStr(new Date(date.getFullYear(), date.getMonth() - 11, 1)), to: today };
  return { from: `${date.getFullYear() - 4}-01-01`, to: today };
}

/** 系统报表默认范围：日 / 自定义 30 天、月 12 个月、年 5 年。 */
export function buildDefaultReportRange(
  granularity: ReportGranularity,
  today: string = todayStr(),
): { from: string; to: string } {
  const date = parseDateStr(today);
  if (granularity === 'day' || granularity === 'custom') return { from: addDays(today, -29), to: today };
  if (granularity === 'month') return { from: toDateStr(new Date(date.getFullYear(), date.getMonth() - 11, 1)), to: today };
  return { from: `${date.getFullYear() - 4}-01-01`, to: today };
}

export function hourDiffLabel(planned: number, actual: number): { text: string; tone: 'ok' | 'under' | 'over' | 'neutral' } {
  const diff = Number((actual - planned).toFixed(2));
  if (planned <= 0 && actual <= 0) return { text: translate('暂无计划与实际记录'), tone: 'neutral' };
  if (planned <= 0) return { text: translate('已投入 {hours} 小时', { hours: formatHours(actual) }), tone: 'neutral' };
  if (diff < 0) return { text: translate('还差 {hours} 小时', { hours: formatHours(Math.abs(diff)) }), tone: 'under' };
  if (diff > 0) return { text: translate('超出计划 {hours} 小时', { hours: formatHours(diff) }), tone: 'over' };
  return { text: translate('与计划持平'), tone: 'ok' };
}


export const LOAD_DAY_RANGE_LIMIT = 366;
export const LOAD_YEAR_RANGE_LIMIT = 1825;

/** 负荷管理默认范围：按日 14 天；按月 6 个月；按季 4 个季度；按年 3 年；任意时段 30 天。 */
export function buildDefaultLoadRange(
  granularity: LoadGranularity,
  today: string = todayStr(),
): { from: string; to: string } {
  const date = parseDateStr(today);
  if (granularity === 'day') return { from: addDays(today, -13), to: today };
  if (granularity === 'month') return { from: toDateStr(new Date(date.getFullYear(), date.getMonth() - 5, 1)), to: today };
  if (granularity === 'quarter') {
    const quarterStartMonth = Math.floor(date.getMonth() / 3) * 3;
    return { from: toDateStr(new Date(date.getFullYear(), quarterStartMonth - 9, 1)), to: today };
  }
  if (granularity === 'year') return { from: `${date.getFullYear() - 2}-01-01`, to: today };
  return { from: addDays(today, -29), to: today };
}

export function loadRangeLimitDays(granularity: LoadGranularity): number {
  return granularity === 'year' ? LOAD_YEAR_RANGE_LIMIT : LOAD_DAY_RANGE_LIMIT;
}
