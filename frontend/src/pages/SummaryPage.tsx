import { useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { AlertCircle, BarChart3, CalendarRange, ChevronDown, ChevronUp, Clock3, Info, SlidersHorizontal, Table2, UsersRound, X } from 'lucide-react';
import { getErrorMessage } from '../api/client';
import { departmentsApi, projectsApi, summariesApi } from '../api/endpoints';
import type { Granularity, UserOption } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { HoursBarChart } from '../components/HoursBarChart';
import { Avatar, Button, EmptyState, ErrorPane, LoadingPane, PageHeader } from '../components/ui';
import { UserPicker } from '../components/UserPicker';
import {
  buildDefaultSummaryRange,
  daysBetween,
  formatHours,
  formatPeriodLabel,
  todayStr,
} from '../lib/date';
import { formatProjectLabel } from '../lib/project';
import { useI18n } from '../preferences/PreferencesContext';

export function SummaryPage() {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const today = todayStr();
  const granularities: { value: Granularity; label: string; hint: string }[] = [
    { value: 'day', label: t('日'), hint: t('按天汇总') },
    { value: 'week', label: t('周'), hint: t('按自然周（周一起始）汇总') },
    { value: 'month', label: t('月'), hint: t('按自然月汇总') },
  ];
  const [granularity, setGranularity] = useState<Granularity>('day');
  const initialRange = buildDefaultSummaryRange('day', today);
  const [from, setFrom] = useState(initialRange.from);
  const [to, setTo] = useState(initialRange.to);
  const [departmentId, setDepartmentId] = useState<number | ''>('');
  const [selectedUser, setSelectedUser] = useState<UserOption | null>(null);
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [sectionId, setSectionId] = useState<number | ''>('');
  const [projectId, setProjectId] = useState<number | ''>('');
  const [userKeyword, setUserKeyword] = useState('');
  const [departmentKeyword, setDepartmentKeyword] = useState('');

  const userId = selectedUser?.id ?? '';

  const departmentsQuery = useQuery({
    queryKey: ['departments'],
    queryFn: () => departmentsApi.list(),
    staleTime: 300_000,
  });
  const departments = departmentsQuery.data ?? [];
  const sectionsQuery = useQuery({
    queryKey: ['sections', departmentId || 'all'],
    queryFn: () => departmentsApi.sections(departmentId || undefined),
    staleTime: 120_000,
  });
  const sections = sectionsQuery.data ?? [];
  const projectsQuery = useQuery({
    queryKey: ['projects', 'all'],
    queryFn: () => projectsApi.list(true),
    staleTime: 120_000,
  });
  const projects = projectsQuery.data ?? [];

  const advancedCount =
    (sectionId !== '' ? 1 : 0) +
    (projectId !== '' ? 1 : 0) +
    (userKeyword.trim() ? 1 : 0) +
    (departmentKeyword.trim() ? 1 : 0);

  const clearAdvanced = () => {
    setSectionId('');
    setProjectId('');
    setUserKeyword('');
    setDepartmentKeyword('');
  };

  const rangeError = useMemo(() => {
    if (!from || !to) return t('请选择开始日期和结束日期。');
    if (from > to) return t('开始日期不能晚于结束日期，请调整时间范围。');
    if (daysBetween(from, to) > 366) return t('单次查询范围不能超过 366 天，请缩小日期范围。');
    return '';
  }, [from, to, t]);

  const summaryQuery = useQuery({
    queryKey: ['summaries', 'work-hours', { granularity, from, to, departmentId, userId, sectionId, projectId, userKeyword, departmentKeyword }],
    queryFn: () =>
      summariesApi.workHours({
        granularity,
        from,
        to,
        departmentId,
        userId,
        sectionId,
        projectId,
        userKeyword: userKeyword.trim() || undefined,
        departmentKeyword: departmentKeyword.trim() || undefined,
      }),
    enabled: !rangeError,
    placeholderData: keepPreviousData,
  });

  const summary = summaryQuery.data;

  const handleGranularity = (next: Granularity) => {
    setGranularity(next);
    const range = buildDefaultSummaryRange(next, today);
    setFrom(range.from);
    setTo(range.to);
  };

  const handleDepartment = (value: string) => {
    const nextDept = value ? Number(value) : '';
    setDepartmentId(nextDept);
    setSectionId('');
    if (selectedUser && nextDept !== '' && selectedUser.departmentId !== nextDept) setSelectedUser(null);
  };

  const periodLabel = (bucket: { startDate: string; endDate: string; label: string }) =>
    formatPeriodLabel(bucket.startDate, bucket.endDate, granularity, locale) || bucket.label;

  const peak = useMemo(() => {
    if (!summary || summary.buckets.length === 0) return null;
    return summary.buckets.reduce((best, item) => (item.hours > best.hours ? item : best), summary.buckets[0]);
  }, [summary]);

  const maxUserHours = useMemo(
    () => (summary ? summary.users.reduce((max, row) => Math.max(max, row.hours), 0) : 0),
    [summary],
  );

  const activeHint = granularities.find((item) => item.value === granularity)?.hint ?? '';

  return (
    <div className="page summary-page">
      <PageHeader
        title={t('工时汇总')}
        description={t('按日、周、月汇总实际工时（来源：work_logs），支持按部门与成员筛选。计划工时口径见「敏捷看板」。')}
      />

      <div className="filter-bar summary-filter" role="search" aria-label={t('工时汇总筛选')}>
        <div className="segmented" role="group" aria-label={t('统计粒度')}>
          {granularities.map((item) => (
            <button
              key={item.value}
              type="button"
              className={`segmented-btn ${granularity === item.value ? 'is-active' : ''}`}
              onClick={() => handleGranularity(item.value)}
              aria-pressed={granularity === item.value}
              title={item.hint}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="filter-date-range">
          <input
            className="input filter-date"
            type="date"
            value={from}
            max={to || today}
            onChange={(event) => setFrom(event.target.value)}
            aria-label={t('开始日期')}
          />
          <span className="filter-date-sep">{t('至')}</span>
          <input
            className="input filter-date"
            type="date"
            value={to}
            min={from || undefined}
            max={today}
            onChange={(event) => setTo(event.target.value)}
            aria-label={t('结束日期')}
          />
        </div>
        <select
          className="select filter-select"
          value={departmentId}
          onChange={(event) => handleDepartment(event.target.value)}
          aria-label={t('按部门筛选')}
        >
          <option value="">{t('全部部门')}</option>
          {departments.map((dept) => (
            <option key={dept.id} value={dept.id}>
              {dept.name}
            </option>
          ))}
        </select>
        <UserPicker
          value={selectedUser}
          onChange={setSelectedUser}
          placeholder={t('成员：输入姓名/账号搜索')}
          className="filter-picker"
          ariaLabel={t('按人员筛选')}
          departmentId={departmentId || undefined}
          allowClear
        />
        <Button
          variant={advancedOpen ? 'primary' : 'secondary'}
          size="sm"
          icon={<SlidersHorizontal size={14} />}
          onClick={() => setAdvancedOpen((open) => !open)}
          aria-expanded={advancedOpen}
        >
          {t('高级查询')}
          {advancedCount > 0 && <span className="advanced-count">{advancedCount}</span>}
          {advancedOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </Button>
        <span className="filter-count">{activeHint}</span>
      </div>

      {advancedOpen && (
        <div className="advanced-panel" aria-label={t('工时汇总高级查询条件')}>
          <div className="advanced-panel-head">
            <p className="advanced-panel-title">
              <SlidersHorizontal size={14} aria-hidden="true" />
              {t('高级查询与模糊匹配')}
            </p>
            <Button variant="ghost" size="sm" onClick={clearAdvanced}>
              {t('重置高级条件')}
            </Button>
          </div>
          <div className="advanced-grid">
            <label className="field">
              <span className="field-label">{t('科室')}</span>
              <select
                className="select"
                value={sectionId}
                onChange={(event) => setSectionId(event.target.value ? Number(event.target.value) : '')}
              >
                <option value="">{t('全部科室')}</option>
                {sections.map((section) => (
                  <option key={section.id} value={section.id}>
                    {section.departmentName} · {section.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">{t('所属项目')}</span>
              <select
                className="select"
                value={projectId}
                onChange={(event) => setProjectId(event.target.value ? Number(event.target.value) : '')}
              >
                <option value="">{t('全部项目')}</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {formatProjectLabel(project)}
                    {project.active ? '' : `（${t('已停用')}）`}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">{t('成员姓名 / 账号（模糊）')}</span>
              <input
                className="input"
                value={userKeyword}
                onChange={(event) => setUserKeyword(event.target.value)}
                placeholder={t('例如：陈思远 或 alice')}
              />
            </label>
            <label className="field">
              <span className="field-label">{t('部门名称（模糊）')}</span>
              <input
                className="input"
                value={departmentKeyword}
                onChange={(event) => setDepartmentKeyword(event.target.value)}
                placeholder={t('例如：软件、测试、硬件')}
              />
            </label>
          </div>
          {advancedCount > 0 && (
            <div className="advanced-panel-foot">
              <Button variant="ghost" size="sm" icon={<X size={13} />} onClick={clearAdvanced}>
                {t('清空高级条件')}
              </Button>
            </div>
          )}
        </div>
      )}

      {rangeError ? (
        <div className="panel">
          <EmptyState
            icon={<AlertCircle size={24} aria-hidden="true" />}
            title={t('日期范围需要调整')}
            description={rangeError}
            action={
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  const range = buildDefaultSummaryRange(granularity, today);
                  setFrom(range.from);
                  setTo(range.to);
                }}
              >
                {t('恢复默认范围')}
              </button>
            }
          />
        </div>
      ) : summaryQuery.isLoading ? (
        <LoadingPane label={t('正在汇总工时…')} />
      ) : summaryQuery.isError ? (
        <div className="panel">
          <ErrorPane message={getErrorMessage(summaryQuery.error)} onRetry={() => void summaryQuery.refetch()} />
        </div>
      ) : summary ? (
        <>
          <section className="summary-stats" aria-label={t('汇总指标')}>
            <div className="summary-stat summary-stat-lead">
              <span className="summary-stat-label">{t('区间总工时')}</span>
              <span className="summary-stat-big">
                {formatHours(summary.totalHours)}
                <small>h</small>
              </span>
              <span className="summary-stat-sub">
                {summary.from} {t('至')} {summary.to}
              </span>
            </div>
            <div className="summary-stat">
              <span className="summary-stat-label">
                <Clock3 size={13} aria-hidden="true" /> {t('工时记录')}
              </span>
              <span className="summary-stat-value">{summary.totalLogs}</span>
              <span className="summary-stat-sub">{t('条 work_logs 记录')}</span>
            </div>
            <div className="summary-stat">
              <span className="summary-stat-label">
                <UsersRound size={13} aria-hidden="true" /> {t('参与人数')}
              </span>
              <span className="summary-stat-value">{summary.users.length}</span>
              <span className="summary-stat-sub">{t('有工时记录成员')}</span>
            </div>
            <div className="summary-stat">
              <span className="summary-stat-label">
                <CalendarRange size={13} aria-hidden="true" /> {t('峰值区间')}
              </span>
              <span className="summary-stat-value summary-stat-peak">
                {peak && peak.hours > 0 ? `${formatHours(peak.hours)}h` : '—'}
              </span>
              <span className="summary-stat-sub">
                {peak && peak.hours > 0 ? periodLabel(peak) : t('暂无工时')}
              </span>
            </div>
          </section>

          <section className="panel chart-panel" aria-label={t('工时趋势')}>
            <header className="panel-head">
              <div>
                <h2 className="panel-title">{t('工时趋势')}</h2>
                <p className="panel-sub">
                  {granularity === 'day' ? t('按日') : granularity === 'week' ? t('按周') : t('按月')}
                  {t('展示实际工时（小时）')}
                  {summaryQuery.isFetching ? ` · ${t('正在更新…')}` : ''}
                </p>
              </div>
              <div className="view-toggle" role="group" aria-label={t('趋势视图切换')}>
                <button
                  type="button"
                  className={`view-toggle-btn ${view === 'chart' ? 'is-active' : ''}`}
                  onClick={() => setView('chart')}
                  aria-pressed={view === 'chart'}
                >
                  <BarChart3 size={14} aria-hidden="true" />
                  {t('图表')}
                </button>
                <button
                  type="button"
                  className={`view-toggle-btn ${view === 'table' ? 'is-active' : ''}`}
                  onClick={() => setView('table')}
                  aria-pressed={view === 'table'}
                >
                  <Table2 size={14} aria-hidden="true" />
                  {t('数据表')}
                </button>
              </div>
            </header>

            {view === 'chart' ? (
              <HoursBarChart data={summary.buckets} granularity={granularity} />
            ) : (
              <div className="summary-bucket-scroll">
                <table className="data-table summary-bucket-table">
                  <thead>
                    <tr>
                      <th>{t('区间')}</th>
                      <th>{t('起止日期')}</th>
                      <th className="num">{t('工时（h）')}</th>
                      <th className="num">{t('记录数')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.buckets.map((bucket) => (
                      <tr key={bucket.key}>
                        <td>{periodLabel(bucket)}</td>
                        <td className="cell-muted">
                          {bucket.startDate === bucket.endDate
                            ? bucket.startDate
                            : `${bucket.startDate} ${t('至')} ${bucket.endDate}`}
                        </td>
                        <td className="num">{formatHours(bucket.hours)}</td>
                        <td className="num">{bucket.logCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div className="summary-lower">
            <section className="panel summary-users" aria-label={t('成员工时分布')}>
              <header className="panel-head">
                <div>
                  <h2 className="panel-title">{t('成员工时分布')}</h2>
                  <p className="panel-sub">{t('按实际工时从高到低排序')}</p>
                </div>
                <span className="panel-badge">{t('{count} 人', { count: summary.users.length })}</span>
              </header>
              {summary.users.length === 0 ? (
                <EmptyState
                  compact
                  icon={<UsersRound size={22} aria-hidden="true" />}
                  title={t('所选范围内没有成员工时记录')}
                  description={t('换一个时间范围或调整部门/人员筛选试试。')}
                />
              ) : (
                <div className="summary-user-scroll">
                  <table className="data-table summary-user-table">
                    <thead>
                      <tr>
                        <th>{t('成员')}</th>
                        <th>{t('部门')}</th>
                        <th>{t('工时占比')}</th>
                        <th className="num">{t('工时')}</th>
                        <th className="num">{t('记录')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.users.map((row) => {
                        const share = summary.totalHours > 0 ? (row.hours / summary.totalHours) * 100 : 0;
                        const width = maxUserHours > 0 ? (row.hours / maxUserHours) * 100 : 0;
                        return (
                          <tr key={row.userId}>
                            <td>
                              <span className="cell-person">
                                <Avatar name={row.userName} id={row.userId} size="sm" />
                                {row.userName}
                                {row.userId === user?.id && <span className="self-tag">{t('我')}</span>}
                              </span>
                            </td>
                            <td className="cell-muted">{row.departmentName}</td>
                            <td>
                              <div className="share-cell">
                                <div className="mini-track">
                                  <div className="mini-fill" style={{ width: `${width}%` }} />
                                </div>
                                <span className="share-value">{Math.round(share)}%</span>
                              </div>
                            </td>
                            <td className="num summary-hours-cell">{formatHours(row.hours)}h</td>
                            <td className="num cell-muted">{row.logCount}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <aside className="panel notes-panel" aria-label={t('统计口径说明')}>
              <header className="panel-head">
                <div>
                  <h2 className="panel-title">
                    <Info size={16} aria-hidden="true" /> {t('口径与刷新说明')}
                  </h2>
                </div>
              </header>
              <ul className="notes-list">
                <li>
                  <strong>{t('工时来源')}</strong>
                  <span>{t('实际工时只汇总 work_logs；新增、修改或删除工时后立即重算任务实际工时与看板。')}</span>
                </li>
                <li>
                  <strong>{t('时间归属')}</strong>
                  <span>{t('按工时日期（log_date）归入日 / 周 / 月；周以周一开始，时区口径为研发中心配置（默认 Asia/Shanghai）。')}</span>
                </li>
                <li>
                  <strong>{t('计划 vs 实际')}</strong>
                  <span>{t('本页只统计实际工时。「今日/本周计划工时」是看板口径：未完成任务剩余工时按工作日均摊到截止日。')}</span>
                </li>
                <li>
                  <strong>{t('数据边界')}</strong>
                  <span>{t('单次查询最多 366 天；敏捷看板读取物化快照，后台任务每 60 秒刷新一次。')}</span>
                </li>
              </ul>
            </aside>
          </div>
        </>
      ) : null}
    </div>
  );
}
