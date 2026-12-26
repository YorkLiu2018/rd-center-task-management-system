import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Edit3,
  Gauge,
  LayoutGrid,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  UserPlus,
  UsersRound,
  X,
} from 'lucide-react';
import { getErrorMessage } from '../api/client';
import { departmentsApi, loadApi, projectsApi } from '../api/endpoints';
import type {
  LoadGranularity,
  LoadGroupDetail,
  LoadLevel,
  LoadSort,
  LoadUserRow,
  UserOption,
} from '../api/types';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { LoadGroupMembersModal } from '../components/LoadGroupMembersModal';
import { Modal } from '../components/Modal';
import { useToast } from '../components/Toast';
import { UserPicker } from '../components/UserPicker';
import {
  Avatar,
  Button,
  EmptyState,
  ErrorPane,
  Field,
  LoadingPane,
  PageHeader,
} from '../components/ui';
import {
  buildDefaultLoadRange,
  daysBetween,
  formatHours,
  formatPeriodLabel,
  loadRangeLimitDays,
  todayStr,
} from '../lib/date';
import { useDebouncedValue } from '../lib/hooks';
import { formatProjectLabel } from '../lib/project';
import { roleNameOf, useRoles } from '../lib/roles';
import { useI18n } from '../preferences/PreferencesContext';

type LoadView = 'compare' | 'board';

function levelLabel(level: LoadLevel, t: (key: string) => string): string {
  switch (level) {
    case 'danger':
      return t('超负荷');
    case 'warning':
      return t('偏高');
    case 'normal':
      return t('正常');
    default:
      return t('偏低');
  }
}

export function LoadPage() {
  const { t, locale } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const rolesQuery = useRoles();
  const roleOptions = rolesQuery.data ?? [];
  const today = todayStr();

  const granularities: { value: LoadGranularity; label: string }[] = [
    { value: 'day', label: t('按日') },
    { value: 'month', label: t('按月') },
    { value: 'quarter', label: t('按季') },
    { value: 'year', label: t('按年') },
    { value: 'custom', label: t('任意时段') },
  ];
  const sortOptions: { value: LoadSort; label: string }[] = [
    { value: 'load', label: t('负荷从高到低') },
    { value: 'planned', label: t('日均计划从高到低') },
    { value: 'actual', label: t('日均实际从高到低') },
    { value: 'tasks', label: t('任务数从多到少') },
    { value: 'name', label: t('姓名排序') },
  ];

  const [view, setView] = useState<LoadView>('compare');
  const [granularity, setGranularity] = useState<LoadGranularity>('day');
  const initialRange = buildDefaultLoadRange('day', today);
  const [from, setFrom] = useState(initialRange.from);
  const [to, setTo] = useState(initialRange.to);
  const [groupId, setGroupId] = useState<number | ''>('');
  const [departmentId, setDepartmentId] = useState<number | ''>('');
  const [sectionId, setSectionId] = useState<number | ''>('');
  const [projectId, setProjectId] = useState<number | ''>('');
  const [sort, setSort] = useState<LoadSort>('load');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [keyword, setKeyword] = useState('');
  const keywordDebounced = useDebouncedValue(keyword.trim(), 300);
  const [directLeader, setDirectLeader] = useState<UserOption | null>(null);
  const [indirectLeader, setIndirectLeader] = useState<UserOption | null>(null);

  const [groupForm, setGroupForm] = useState<{ open: boolean; target: LoadGroupDetail | null }>({
    open: false,
    target: null,
  });
  const [membersGroupId, setMembersGroupId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<LoadGroupDetail | null>(null);
  const [deleteError, setDeleteError] = useState('');

  const rangeError = useMemo(() => {
    if (!from || !to) return t('请选择开始日期和结束日期。');
    if (from > to) return t('开始日期不能晚于结束日期，请调整时间范围。');
    const days = daysBetween(from, to) + 1;
    const limit = loadRangeLimitDays(granularity);
    if (days > limit) {
      return granularity === 'year'
        ? t('按年查询范围不能超过 1825 天（约 5 年），请缩小日期范围。')
        : t('按日 / 按月 / 按季 / 任意时段查询范围不能超过 366 天，请缩小日期范围或改用按年查询。');
    }
    return '';
  }, [from, to, granularity, t]);

  const groupsQuery = useQuery({
    queryKey: ['load', 'groups'],
    queryFn: () => loadApi.groups(),
  });
  const groups = groupsQuery.data ?? [];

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

  const params = useMemo(
    () => ({
      granularity,
      from,
      to,
      groupId,
      departmentId,
      sectionId,
      projectId,
      keyword: keywordDebounced || undefined,
      sort,
      directLeaderId: directLeader?.id ?? ('' as const),
      indirectLeaderId: indirectLeader?.id ?? ('' as const),
    }),
    [granularity, from, to, groupId, departmentId, sectionId, projectId, keywordDebounced, sort, directLeader, indirectLeader],
  );

  const overviewQuery = useQuery({
    queryKey: ['load', 'overview', params],
    queryFn: () => loadApi.overview(params),
    enabled: !rangeError,
    placeholderData: keepPreviousData,
  });
  const data = overviewQuery.data;

  const selectedGroup = groups.find((group) => group.id === groupId) ?? null;

  const deleteMutation = useMutation({
    mutationFn: (id: number) => loadApi.deleteGroup(id),
    onSuccess: (_result, id) => {
      toast.success(t('分组已删除'));
      setDeleteTarget(null);
      setDeleteError('');
      if (groupId === id) setGroupId('');
      if (membersGroupId === id) setMembersGroupId(null);
      queryClient.invalidateQueries({ queryKey: ['load', 'groups'] });
      // 不在此处 invalidate overview：清空 groupId 后查询键变化会自动重新请求，避免用已删除的分组 id 触发 400。
      queryClient.removeQueries({ queryKey: ['load', 'overview'], type: 'inactive' });
    },
    onError: (error) => {
      setDeleteError(getErrorMessage(error));
      queryClient.invalidateQueries({ queryKey: ['load', 'groups'] });
    },
  });

  const handleGranularity = (next: LoadGranularity) => {
    setGranularity(next);
    const range = buildDefaultLoadRange(next, today);
    setFrom(range.from);
    setTo(range.to);
  };

  const resetRange = () => {
    const range = buildDefaultLoadRange(granularity, today);
    setFrom(range.from);
    setTo(range.to);
  };

  const advancedCount =
    (keyword.trim() ? 1 : 0) + (directLeader ? 1 : 0) + (indirectLeader ? 1 : 0);

  const clearAdvanced = () => {
    setKeyword('');
    setDirectLeader(null);
    setIndirectLeader(null);
  };

  const resetFilters = () => {
    setGroupId('');
    setDepartmentId('');
    setSectionId('');
    setProjectId('');
    clearAdvanced();
  };

  const handleDepartment = (value: string) => {
    setDepartmentId(value ? Number(value) : '');
    setSectionId('');
  };

  const rangeChanged = (() => {
    const defaults = buildDefaultLoadRange(granularity, today);
    return from !== defaults.from || to !== defaults.to;
  })();
  const filtersActive = groupId !== '' || departmentId !== '' || sectionId !== '' || projectId !== '' || advancedCount > 0;
  const maxHours = data
    ? data.users.reduce((max, row) => Math.max(max, row.plannedHours, row.actualHours), 0)
    : 0;

  const periodHeader = (startDate: string, endDate: string, fallback: string) =>
    formatPeriodLabel(startDate, endDate, granularity, locale) || fallback;

  const openEditGroup = () => {
    if (!selectedGroup) return;
    queryClient
      .fetchQuery({ queryKey: ['load', 'group', selectedGroup.id], queryFn: () => loadApi.group(selectedGroup.id) })
      .then((detail) => setGroupForm({ open: true, target: detail }))
      .catch((error) => toast.error(getErrorMessage(error)));
  };

  return (
    <div className="page load-page">
      <PageHeader
        title={t('负荷管理')}
        description={t('将科室、项目组、部门等任意成员组合成分组，按日 / 月 / 季 / 年 / 任意时段对比全员计划工时、实际工时与任务数；每日计划或实际工时低于 9h 绿色、超过 10h 橙色、超过 13h 红色，并提供自动排序的负荷看板辅助任务分配。')}
        actions={
          <div className="load-head-actions">
            <Button
              variant="secondary"
              icon={<UsersRound size={15} />}
              onClick={() => setGroupForm({ open: true, target: null })}
            >
              {t('新建分组')}
            </Button>
          </div>
        }
      />

      <section className="panel load-filters" aria-label={t('负荷管理筛选')}>
        <div className="load-filter-row">
          <div className="segmented" role="group" aria-label={t('负荷时间粒度')}>
            {granularities.map((item) => (
              <button
                key={item.value}
                type="button"
                className={`segmented-btn ${granularity === item.value ? 'is-active' : ''}`}
                onClick={() => handleGranularity(item.value)}
                aria-pressed={granularity === item.value}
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
              onChange={(event) => setTo(event.target.value)}
              aria-label={t('结束日期')}
            />
          </div>
          {rangeChanged && (
            <Button variant="ghost" size="sm" icon={<RotateCcw size={14} />} onClick={resetRange}>
              {t('恢复默认范围')}
            </Button>
          )}
          <div className="segmented load-view-toggle" role="group" aria-label={t('负荷视图切换')}>
            <button
              type="button"
              className={`segmented-btn ${view === 'compare' ? 'is-active' : ''}`}
              onClick={() => setView('compare')}
              aria-pressed={view === 'compare'}
            >
              <BarChart3 size={14} aria-hidden="true" />
              {t('负荷对比')}
            </button>
            <button
              type="button"
              className={`segmented-btn ${view === 'board' ? 'is-active' : ''}`}
              onClick={() => setView('board')}
              aria-pressed={view === 'board'}
            >
              <LayoutGrid size={14} aria-hidden="true" />
              {t('负荷看板')}
            </button>
          </div>
        </div>

        <div className="load-filter-row load-filter-row-secondary">
          <select
            className="select filter-select"
            value={groupId}
            onChange={(event) => setGroupId(event.target.value ? Number(event.target.value) : '')}
            aria-label={t('按分组筛选')}
          >
            <option value="">{t('全部成员')}</option>
            {groups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name}（{t('{count} 人', { count: group.memberCount })}）
              </option>
            ))}
          </select>
          <select
            className="select filter-select"
            value={departmentId}
            onChange={(event) => handleDepartment(event.target.value)}
            aria-label={t('按部门筛选')}
          >
            <option value="">{t('全部部门')}</option>
            {departments.map((dept) => (
              <option key={dept.id} value={dept.id}>{dept.name}</option>
            ))}
          </select>
          <select
            className="select filter-select"
            value={sectionId}
            onChange={(event) => setSectionId(event.target.value ? Number(event.target.value) : '')}
            aria-label={t('按科室筛选')}
          >
            <option value="">{t('全部科室')}</option>
            {sections.map((section) => (
              <option key={section.id} value={section.id}>
                {section.departmentName} · {section.name}
              </option>
            ))}
          </select>
          <select
            className="select filter-select"
            value={projectId}
            onChange={(event) => setProjectId(event.target.value ? Number(event.target.value) : '')}
            aria-label={t('按项目筛选')}
          >
            <option value="">{t('全部项目')}</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {formatProjectLabel(project)}
                {project.active ? '' : `（${t('已停用')}）`}
              </option>
            ))}
          </select>
          <select
            className="select filter-select"
            value={sort}
            onChange={(event) => setSort(event.target.value as LoadSort)}
            aria-label={t('排序方式')}
          >
            {sortOptions.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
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
          {filtersActive && (
            <Button variant="ghost" size="sm" onClick={resetFilters}>
              {t('清空筛选')}
            </Button>
          )}
          <span className="load-filter-note">
            {t('计划工时口径与敏捷看板一致；实际工时来自工时日志')}
          </span>
        </div>

        {advancedOpen && (
          <div className="advanced-panel load-advanced-panel" aria-label={t('负荷管理高级查询条件')}>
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
                <span className="field-label">{t('成员姓名 / 账号 / 部门 / 科室（模糊）')}</span>
                <input
                  className="input"
                  value={keyword}
                  onChange={(event) => setKeyword(event.target.value)}
                  placeholder={t('例如：陈思远、软件一科')}
                />
              </label>
              <div className="field">
                <span className="field-label">{t('直接领导（N+1）')}</span>
                <UserPicker
                  value={directLeader}
                  onChange={setDirectLeader}
                  placeholder={t('输入姓名/账号搜索直接领导')}
                  ariaLabel={t('按直接领导筛选成员')}
                  allowClear
                />
              </div>
              <div className="field">
                <span className="field-label">{t('间接领导（N+2）')}</span>
                <UserPicker
                  value={indirectLeader}
                  onChange={setIndirectLeader}
                  placeholder={t('输入姓名/账号搜索间接领导')}
                  ariaLabel={t('按间接领导筛选成员')}
                  allowClear
                />
              </div>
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

        {selectedGroup && (
          <div className="load-group-bar">
            <div className="load-group-info">
              <span className="load-group-name">
                <UsersRound size={14} aria-hidden="true" />
                {selectedGroup.name}
              </span>
              <span className="load-group-meta">
                {t('{count} 人 · 创建人 {creator}', {
                  count: selectedGroup.memberCount,
                  creator: selectedGroup.createdByName,
                })}
                {selectedGroup.description ? ` · ${selectedGroup.description}` : ''}
              </span>
            </div>
            <div className="load-group-actions">
              <Button
                variant="secondary"
                size="sm"
                icon={<UserPlus size={14} />}
                onClick={() => setMembersGroupId(selectedGroup.id)}
              >
                {t('管理成员')}
              </Button>
              {selectedGroup.canEdit && (
                <>
                  <Button variant="ghost" size="sm" icon={<Edit3 size={14} />} onClick={openEditGroup}>
                    {t('编辑分组')}
                  </Button>
                  <Button
                    variant="danger-ghost"
                    size="sm"
                    icon={<Trash2 size={14} />}
                    onClick={() => {
                      setDeleteError('');
                      queryClient
                        .fetchQuery({
                          queryKey: ['load', 'group', selectedGroup.id],
                          queryFn: () => loadApi.group(selectedGroup.id),
                        })
                        .then((detail) => setDeleteTarget(detail))
                        .catch((error) => toast.error(getErrorMessage(error)));
                    }}
                  >
                    {t('删除分组')}
                  </Button>
                </>
              )}
            </div>
          </div>
        )}

        {rangeError && (
          <p className="inline-error load-range-error" role="alert">
            <AlertCircle size={14} aria-hidden="true" /> {rangeError}
            <button type="button" className="link-btn" onClick={resetRange}>
              {t('恢复默认范围')}
            </button>
          </p>
        )}
      </section>

      <div className="load-legend" aria-label={t('负荷颜色图例')}>
        <span className="load-legend-title">
          <Gauge size={14} aria-hidden="true" />
          {t('颜色阈值')}
        </span>
        <span className="load-legend-item level-under">{t('低于 9h · 绿色（负荷偏低）')}</span>
        <span className="load-legend-item level-normal">{t('9–10h · 正常')}</span>
        <span className="load-legend-item level-warning">{t('超过 10h · 橙色（偏高）')}</span>
        <span className="load-legend-item level-danger">{t('超过 13h · 红色（超负荷）')}</span>
        <span className="load-legend-note">
          {t('按日按当日工时判定；按月 / 按季 / 按年 / 任意时段按区间内日均工时判定')}
        </span>
      </div>

      {rangeError ? (
        <div className="panel">
          <EmptyState
            icon={<AlertCircle size={24} aria-hidden="true" />}
            title={t('日期范围需要调整')}
            description={rangeError}
            action={
              <Button variant="secondary" onClick={resetRange}>
                {t('恢复默认范围')}
              </Button>
            }
          />
        </div>
      ) : overviewQuery.isLoading ? (
        <LoadingPane label={t('正在计算负荷数据…')} />
      ) : overviewQuery.isError ? (
        <div className="panel">
          <ErrorPane message={getErrorMessage(overviewQuery.error)} onRetry={() => void overviewQuery.refetch()} />
        </div>
      ) : data ? (
        <>
          <section className="load-kpis" aria-label={t('负荷汇总指标')}>
            <div className="report-kpi load-kpi-lead">
              <span className="report-kpi-label">{t('筛选范围')}</span>
              <span className="report-kpi-range">
                {data.from} {t('至')} {data.to}
              </span>
              <span className="report-kpi-sub">
                {t('{workdays} 个工作日 · {count} 名成员', { workdays: data.workdays, count: data.summary.userCount })}
                {data.groupName ? ` · ${data.groupName}` : ''}
              </span>
            </div>
            <div className="report-kpi">
              <span className="report-kpi-label">{t('计划工时合计')}</span>
              <span className="report-kpi-value">
                {formatHours(data.summary.plannedHours)}
                <small>h</small>
              </span>
              <span className="report-kpi-sub">
                {t('日均 {hours}h', { hours: formatHours(data.summary.plannedDailyAvg) })}
              </span>
            </div>
            <div className="report-kpi">
              <span className="report-kpi-label">{t('实际工时合计')}</span>
              <span className="report-kpi-value">
                {formatHours(data.summary.actualHours)}
                <small>h</small>
              </span>
              <span className="report-kpi-sub">
                {t('日均 {hours}h', { hours: formatHours(data.summary.actualDailyAvg) })}
              </span>
            </div>
            <div className="report-kpi">
              <span className="report-kpi-label">{t('任务数')}</span>
              <span className="report-kpi-value">{data.summary.taskCount}</span>
              <span className="report-kpi-sub">
                {t('已完成 {completed} · 在办 {open}', {
                  completed: data.summary.completedTaskCount,
                  open: data.summary.openTaskCount,
                })}
              </span>
            </div>
          </section>

          {data.users.length === 0 ? (
            <div className="panel">
              <EmptyState
                icon={<UsersRound size={24} aria-hidden="true" />}
                title={t('当前范围内没有成员')}
                description={t('请调整分组、部门、科室或项目筛选条件。')}
                action={
                  filtersActive ? (
                    <Button variant="secondary" onClick={resetFilters}>
                      {t('清空筛选')}
                    </Button>
                  ) : undefined
                }
              />
            </div>
          ) : view === 'compare' ? (
            <>
              <section className="panel load-compare-panel" aria-label={t('全员工时与任务数对比')}>
                <header className="panel-head">
                  <div>
                    <h2 className="panel-title">
                      <BarChart3 size={16} aria-hidden="true" /> {t('全员工时与任务数对比')}
                    </h2>
                    <p className="panel-sub">
                      {t('全员展示，包含零负荷成员；数值为所选区间合计，颜色标签按区间日均工时判定')}
                      {overviewQuery.isFetching ? ` · ${t('正在更新…')}` : ''}
                    </p>
                  </div>
                  <div className="load-series-legend" aria-hidden="true">
                    <span className="load-series-item">
                      <span className="load-series-dot load-series-planned" /> {t('计划工时')}
                    </span>
                    <span className="load-series-item">
                      <span className="load-series-dot load-series-actual" /> {t('实际工时')}
                    </span>
                  </div>
                </header>
                <ul className="load-compare-list">
                  {data.users.map((row) => {
                    const plannedWidth = maxHours > 0 ? (row.plannedHours / maxHours) * 100 : 0;
                    const actualWidth = maxHours > 0 ? (row.actualHours / maxHours) * 100 : 0;
                    return (
                      <li key={row.userId} className="load-compare-row">
                        <div className="load-compare-person">
                          <Avatar name={row.name} id={row.userId} size="sm" />
                          <span className="load-compare-person-text">
                            <span className="load-person-name">{row.name}</span>
                            <span className="load-person-meta">
                              {row.departmentName}
                              {row.sectionName ? ` · ${row.sectionName}` : ''} · {roleNameOf(roleOptions, row.role)}
                            </span>
                          </span>
                        </div>
                        <div className="load-compare-bars">
                          <div className="load-bar-row">
                            <span className="load-bar-label">{t('计划')}</span>
                            <div className="load-bar-track">
                              <div className="load-bar-fill load-bar-planned" style={{ width: `${plannedWidth}%` }} />
                            </div>
                            <span className="load-bar-value">{formatHours(row.plannedHours)}h</span>
                          </div>
                          <div className="load-bar-row">
                            <span className="load-bar-label">{t('实际')}</span>
                            <div className="load-bar-track">
                              <div className="load-bar-fill load-bar-actual" style={{ width: `${actualWidth}%` }} />
                            </div>
                            <span className="load-bar-value">{formatHours(row.actualHours)}h</span>
                          </div>
                        </div>
                        <div className="load-compare-stats">
                          <span className="load-task-chip">
                            {t('任务 {count}', { count: row.taskCount })} · {t('在办 {count}', { count: row.openTaskCount })}
                          </span>
                          <span className="load-daily-chip">
                            {t('日均 计划 {planned}h / 实际 {actual}h', {
                              planned: formatHours(row.plannedDailyAvg),
                              actual: formatHours(row.actualDailyAvg),
                            })}
                          </span>
                          <span className={`load-level-pill level-${row.loadLevel}`}>
                            {levelLabel(row.loadLevel, t)}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>

              <section className="panel load-matrix-panel" aria-label={t('按周期负荷对比')}>
                <header className="panel-head">
                  <div>
                    <h2 className="panel-title">
                      <LayoutGrid size={16} aria-hidden="true" /> {t('按周期负荷对比')}
                    </h2>
                    <p className="panel-sub">
                      {t('单元格内每格显示计划 / 实际工时并按阈值着色；鼠标悬停查看日均工时与任务数')}
                    </p>
                  </div>
                  <span className="panel-badge">
                    {t('{periods} 个周期 · {users} 人', { periods: data.periods.length, users: data.users.length })}
                  </span>
                </header>
                <div className="load-matrix-scroll">
                  <table className="data-table load-matrix">
                    <thead>
                      <tr>
                        <th className="load-sticky-col">{t('成员')}</th>
                        {data.periods.map((period) => (
                          <th key={period.key} className="load-period-th">
                            <span>{periodHeader(period.startDate, period.endDate, period.label)}</span>
                            <small>{t('{count} 个工作日', { count: period.workdays })}</small>
                          </th>
                        ))}
                        <th className="num">{t('区间计划')}</th>
                        <th className="num">{t('区间实际')}</th>
                        <th className="num">{t('任务数')}</th>
                        <th>{t('负荷')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.users.map((row) => (
                        <tr key={row.userId}>
                          <td className="load-sticky-col load-matrix-person">
                            <Avatar name={row.name} id={row.userId} size="sm" />
                            <span className="load-matrix-person-text">
                              <span className="load-person-name">{row.name}</span>
                              <span className="load-person-meta">
                                {row.departmentName}
                                {row.sectionName ? ` · ${row.sectionName}` : ''}
                              </span>
                            </span>
                          </td>
                          {row.cells.map((cell) => (
                            <td
                              key={cell.periodKey}
                              className="load-matrix-cell"
                              title={t('计划 {planned}h（日均 {plannedAvg}h）· 实际 {actual}h（日均 {actualAvg}h）· 任务 {tasks} 项 · 工时记录 {logs} 条', {
                                planned: formatHours(cell.plannedHours),
                                plannedAvg: formatHours(cell.plannedDailyAvg),
                                actual: formatHours(cell.actualHours),
                                actualAvg: formatHours(cell.actualDailyAvg),
                                tasks: cell.taskCount,
                                logs: cell.logCount,
                              })}
                            >
                              <span className={`load-val level-${cell.plannedLevel}`}>
                                <small>{t('计')}</small>
                                {formatHours(cell.plannedHours)}
                              </span>
                              <span className={`load-val level-${cell.actualLevel}`}>
                                <small>{t('实')}</small>
                                {formatHours(cell.actualHours)}
                              </span>
                            </td>
                          ))}
                          <td className="num load-total-cell">
                            <span>{formatHours(row.plannedHours)}h</span>
                            <small>{t('日均 {hours}h', { hours: formatHours(row.plannedDailyAvg) })}</small>
                          </td>
                          <td className="num load-total-cell">
                            <span>{formatHours(row.actualHours)}h</span>
                            <small>{t('日均 {hours}h', { hours: formatHours(row.actualDailyAvg) })}</small>
                          </td>
                          <td className="num load-total-cell">
                            <span>{row.taskCount}</span>
                            <small>{t('在办 {count}', { count: row.openTaskCount })}</small>
                          </td>
                          <td>
                            <span className={`load-level-pill level-${row.loadLevel}`}>
                              {levelLabel(row.loadLevel, t)}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          ) : (
            <section className="panel load-board-panel" aria-label={t('负荷看板')}>
              <header className="panel-head">
                <div>
                  <h2 className="panel-title">
                    <Gauge size={16} aria-hidden="true" /> {t('全员负荷看板')}
                  </h2>
                  <p className="panel-sub">
                    {sort === 'load'
                      ? t('自动按负荷严重程度排序（超负荷 > 偏高 > 正常 > 偏低，同级别按日均工时降序），便于快速识别与调配')
                      : t('当前按所选排序方式展示，可切换为「负荷从高到低」自动排序')}
                  </p>
                </div>
                <span className="panel-badge">{t('{count} 人', { count: data.users.length })}</span>
              </header>
              <div className="load-board-grid">
                {data.users.map((row, index) => (
                  <LoadBoardCard key={row.userId} row={row} rank={index + 1} t={t} />
                ))}
              </div>
            </section>
          )}

          <p className="report-footnote">
            {t('口径说明：计划工时复用敏捷看板口径（未完成任务剩余工时按工作日均摊到截止日，周末不计）；实际工时来自工时日志 work_logs；区间任务数按任务截止日期归集，在办任务数为当前未完成任务数；若按项目筛选，则仅统计该项目下的任务与工时及参与该项目的成员。')}
          </p>
        </>
      ) : null}

      <LoadGroupFormModal
        open={groupForm.open}
        target={groupForm.target}
        onClose={() => setGroupForm({ open: false, target: null })}
        onSaved={(detail) => {
          queryClient.invalidateQueries({ queryKey: ['load', 'groups'] });
          queryClient.setQueryData(['load', 'group', detail.id], detail);
          queryClient.invalidateQueries({ queryKey: ['load', 'overview'] });
          toast.success(groupForm.target ? t('分组已更新') : t('分组已创建'));
          setGroupForm({ open: false, target: null });
          setGroupId(detail.id);
          if (!groupForm.target) setMembersGroupId(detail.id);
        }}
      />

      <LoadGroupMembersModal
        open={membersGroupId !== null}
        groupId={membersGroupId}
        onClose={() => {
          setMembersGroupId(null);
          queryClient.invalidateQueries({ queryKey: ['load', 'groups'] });
          queryClient.invalidateQueries({ queryKey: ['load', 'overview'] });
        }}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        title={t('删除分组')}
        confirmLabel={t('确认删除')}
        danger
        pending={deleteMutation.isPending}
        onCancel={() => {
          if (!deleteMutation.isPending) {
            setDeleteTarget(null);
            setDeleteError('');
          }
        }}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
        }}
      >
        <p className="confirm-text">
          {t('确定删除分组「{name}」吗？仅删除分组本身，不会删除成员账号、任务或工时数据。', {
            name: deleteTarget?.name ?? '',
          })}
        </p>
        {deleteError && (
          <p className="inline-error" role="alert">
            {deleteError}
          </p>
        )}
      </ConfirmDialog>
    </div>
  );
}

function LoadBoardCard({
  row,
  rank,
  t,
}: {
  row: LoadUserRow;
  rank: number;
  t: (key: string, vars?: Record<string, string | number>) => string;
}) {
  const rolesQuery = useRoles();
  const roleOptions = rolesQuery.data ?? [];
  const dailyPeak = Math.max(row.plannedDailyAvg, row.actualDailyAvg);
  const meterWidth = Math.min(100, Math.max(dailyPeak > 0 ? 4 : 0, (dailyPeak / 13) * 100));
  return (
    <article className={`load-board-card level-border-${row.loadLevel}`} aria-label={`${row.name} ${levelLabel(row.loadLevel, t)}`}>
      <header className="load-board-card-head">
        <span className="load-rank">#{rank}</span>
        <Avatar name={row.name} id={row.userId} size="md" />
        <span className="load-board-person">
          <span className="load-person-name">{row.name}</span>
          <span className="load-person-meta">
            {row.departmentName}
            {row.sectionName ? ` · ${row.sectionName}` : ''} · {roleNameOf(roleOptions, row.role)}
          </span>
        </span>
        <span className={`load-level-pill level-${row.loadLevel}`}>{levelLabel(row.loadLevel, t)}</span>
      </header>
      <div className="load-board-metrics">
        <div className="load-board-metric">
          <span>{t('日均计划')}</span>
          <strong>{formatHours(row.plannedDailyAvg)}h</strong>
        </div>
        <div className="load-board-metric">
          <span>{t('日均实际')}</span>
          <strong>{formatHours(row.actualDailyAvg)}h</strong>
        </div>
        <div className="load-board-metric">
          <span>{t('区间计划')}</span>
          <strong>{formatHours(row.plannedHours)}h</strong>
        </div>
        <div className="load-board-metric">
          <span>{t('区间实际')}</span>
          <strong>{formatHours(row.actualHours)}h</strong>
        </div>
        <div className="load-board-metric">
          <span>{t('任务数')}</span>
          <strong>{row.taskCount}</strong>
        </div>
        <div className="load-board-metric">
          <span>{t('在办任务')}</span>
          <strong>{row.openTaskCount}</strong>
        </div>
      </div>
      <div className="load-board-meter" aria-hidden="true">
        <div className={`load-board-meter-fill level-bg-${row.loadLevel}`} style={{ width: `${meterWidth}%` }} />
      </div>
      <p className="load-board-hint">
        {t('日均负荷峰值 {hours}h（阈值参考：9h / 10h / 13h）', { hours: formatHours(dailyPeak) })}
      </p>
    </article>
  );
}

function LoadGroupFormModal({
  open,
  target,
  onClose,
  onSaved,
}: {
  open: boolean;
  target: LoadGroupDetail | null;
  onClose: () => void;
  onSaved: (detail: LoadGroupDetail) => void;
}) {
  const { t } = useI18n();
  const isEdit = Boolean(target);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState('');
  const [nameError, setNameError] = useState('');

  useEffect(() => {
    if (!open) return;
    setName(target?.name ?? '');
    setDescription(target?.description ?? '');
    setFormError('');
    setNameError('');
  }, [open, target]);

  const mutation = useMutation({
    mutationFn: () => {
      const payload = { name: name.trim(), description: description.trim() ? description.trim() : null };
      return isEdit && target ? loadApi.updateGroup(target.id, payload) : loadApi.createGroup(payload);
    },
    onSuccess: onSaved,
    onError: (error) => setFormError(getErrorMessage(error)),
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    if (!name.trim()) {
      setNameError(t('请填写分组名称。'));
      return;
    }
    if (name.trim().length > 64) {
      setNameError(t('分组名称不能超过 64 个字符。'));
      return;
    }
    if (description.trim().length > 255) {
      setFormError(t('分组说明不能超过 255 个字符。'));
      return;
    }
    setNameError('');
    mutation.mutate();
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!mutation.isPending) onClose();
      }}
      title={isEdit ? t('编辑分组') : t('新建分组')}
      description={
        isEdit
          ? t('修改分组名称或说明；成员调整请使用「管理成员」。')
          : t('可以按科室、项目组、部门或任意名称建立分组，创建后可批量筛选并添加成员。')
      }
      size="sm"
      busy={mutation.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            {t('取消')}
          </Button>
          <Button variant="primary" type="submit" form="load-group-form" loading={mutation.isPending}>
            {isEdit ? t('保存修改') : t('创建分组')}
          </Button>
        </>
      }
    >
      <form id="load-group-form" className="form-grid" onSubmit={handleSubmit} noValidate>
        {formError && (
          <div className="form-error span-2" role="alert">
            <AlertCircle size={16} aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}
        <Field label={t('分组名称')} required error={nameError} className="span-2">
          <input
            className="input"
            data-autofocus="true"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={64}
            placeholder={t('例如：软件一科、北辰项目组')}
          />
        </Field>
        <Field label={t('分组说明')} hint={t('可选，最多 255 个字符')} className="span-2">
          <input
            className="input"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={255}
            placeholder={t('例如：用于日常负荷观察与任务调配')}
          />
        </Field>
      </form>
    </Modal>
  );
}
