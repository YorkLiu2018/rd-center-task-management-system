import { AlertTriangle, CalendarDays, CalendarRange, ShieldCheck } from 'lucide-react';
import type { BoardSnapshotData } from '../api/types';
import { useI18n } from '../preferences/PreferencesContext';
import { formatBlockedDuration, formatDateCN, formatHours, hourDiffLabel } from '../lib/date';

export function WorkloadLedger({ board }: { board: BoardSnapshotData }) {
  const { t } = useI18n();
  const { today, week, counts, tasks } = board;
  const todayDiff = hourDiffLabel(today.plannedHours, today.actualHours);
  const weekDiff = hourDiffLabel(week.plannedHours, week.actualHours);
  const scaleMax = Math.max(today.plannedHours, today.actualHours, 4);
  const planPct = Math.max(0, Math.min(100, (today.plannedHours / scaleMax) * 100));
  const actualPct = Math.max(0, Math.min(100, (today.actualHours / scaleMax) * 100));
  const weekPct = week.plannedHours > 0 ? Math.min(100, (week.actualHours / week.plannedHours) * 100) : 0;
  const weekRatio = week.plannedHours > 0 ? Math.round((week.actualHours / week.plannedHours) * 100) : null;
  const blocked = tasks.filter((task) => task.status === 'blocked');

  return (
    <section className="ledger-grid" aria-label={t('工时概览')}>
      <article className="ledger-card ledger-today">
        <div className="ledger-kicker">
          <CalendarDays size={14} aria-hidden="true" />
          {t('今日 · {date}', { date: formatDateCN(today.date, { weekday: true }) })}
        </div>
        <div className="ledger-today-main">
          <div className="ledger-hero">
            <span className="ledger-hero-label">{t('实际投入')}</span>
            <span className="ledger-big">
              {formatHours(today.actualHours)}
              <span className="unit">h</span>
            </span>
          </div>
          <div className="ledger-vs">
            <span className="ledger-vs-label">{t('今日计划')}</span>
            <span className="ledger-vs-value">
              {formatHours(today.plannedHours)}
              <small>h</small>
            </span>
            <span className={`delta-chip delta-${todayDiff.tone}`}>{todayDiff.text}</span>
          </div>
        </div>
        <div
          className="beam-list"
          role="img"
          aria-label={t('今日实际 {actual} 小时，今日计划 {planned} 小时', {
            actual: formatHours(today.actualHours),
            planned: formatHours(today.plannedHours),
          })}
        >
          <div className="beam-row">
            <span className="beam-name">{t('计划')}</span>
            <div className="beam-track">
              <div className="beam-fill beam-plan" style={{ width: `${planPct}%` }} />
            </div>
            <span className="beam-value">{formatHours(today.plannedHours)}h</span>
          </div>
          <div className="beam-row">
            <span className="beam-name">{t('实际')}</span>
            <div className="beam-track">
              <div className="beam-fill beam-actual" style={{ width: `${actualPct}%` }} />
            </div>
            <span className="beam-value">{formatHours(today.actualHours)}h</span>
          </div>
        </div>
        <p className="ledger-foot">{t('计划口径：未完成任务剩余工时按工作日均摊至截止日')}</p>
      </article>

      <article className="ledger-card ledger-week">
        <div className="ledger-kicker">
          <CalendarRange size={14} aria-hidden="true" />
          {t('本周 · {start}–{end}', {
            start: formatDateCN(week.startDate),
            end: formatDateCN(week.endDate),
          })}
        </div>
        <div className="week-numbers">
          <div className="week-stat">
            <span className="week-stat-label">{t('计划')}</span>
            <span className="week-stat-value">
              {formatHours(week.plannedHours)}
              <small>h</small>
            </span>
          </div>
          <div className="week-stat">
            <span className="week-stat-label">{t('实际')}</span>
            <span className="week-stat-value week-stat-actual">
              {formatHours(week.actualHours)}
              <small>h</small>
            </span>
          </div>
        </div>
        <div className="week-meter">
          <div className="week-meter-head">
            <span>{t('周投入进度')}</span>
            <span>{weekRatio === null ? t('暂无计划') : `${weekRatio}%`}</span>
          </div>
          <div className="week-meter-track">
            <div className="week-meter-fill" style={{ width: `${weekPct}%` }} />
          </div>
        </div>
        <span className={`delta-chip delta-${weekDiff.tone}`}>{weekDiff.text}</span>
      </article>

      <article className={`ledger-card ledger-blocked ${blocked.length > 0 ? 'is-alert' : 'is-clear'}`}>
        <div className="ledger-kicker">
          {blocked.length > 0 ? (
            <AlertTriangle size={14} aria-hidden="true" />
          ) : (
            <ShieldCheck size={14} aria-hidden="true" />
          )}
          {t('阻塞提醒')}
        </div>
        {blocked.length > 0 ? (
          <>
            <div className="blocked-count">
              <span className="blocked-count-num">{counts.blocked}</span>
              <span className="blocked-count-unit">{t('{count} 项任务阻塞中', { count: counts.blocked })}</span>
            </div>
            <ul className="blocked-mini-list">
              {blocked.slice(0, 2).map((task) => (
                <li key={task.id}>
                  <p className="blocked-mini-title">{task.title}</p>
                  <p className="blocked-mini-time">
                    {t('已阻塞 {duration}', { duration: formatBlockedDuration(task.blockedDurationHours) })}
                  </p>
                  <p className="blocked-mini-reason">{task.blockedReason ?? t('未填写阻塞原因')}</p>
                </li>
              ))}
              {blocked.length > 2 && (
                <li className="blocked-more">{t('另有 {count} 项阻塞，请在右侧看板查看。', { count: blocked.length - 2 })}</li>
              )}
            </ul>
          </>
        ) : (
          <div className="blocked-clear">
            <span className="blocked-clear-icon">
              <ShieldCheck size={22} aria-hidden="true" />
            </span>
            <div>
              <p className="blocked-clear-title">{t('当前没有阻塞任务')}</p>
              <p className="blocked-clear-desc">
                {t('{count} 项在办任务都在正常推进。', { count: counts.active })}
              </p>
            </div>
          </div>
        )}
      </article>
    </section>
  );
}
