import { useMemo, useState } from 'react';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  BarChart3,
  Briefcase,
  Building2,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  FileText,
  Layers,
  SlidersHorizontal,
  Table2,
  UsersRound,
  X,
} from 'lucide-react';
import { downloadFile, getErrorMessage } from '../api/client';
import { departmentsApi, projectsApi, reportsApi, type ReportParams } from '../api/endpoints';
import type { ReportGranularity, UserOption } from '../api/types';
import { TrendChart } from '../components/TrendChart';
import { useToast } from '../components/Toast';
import { Avatar, Button, EmptyState, ErrorPane, LoadingPane, PageHeader } from '../components/ui';
import { UserPicker } from '../components/UserPicker';
import {
  buildDefaultReportRange,
  daysBetween,
  formatDateTime,
  formatHours,
  formatPeriodLabel,
  todayStr,
} from '../lib/date';
import { formatProjectLabel } from '../lib/project';
import { roleNameOf, rolePillClass, useRoles } from '../lib/roles';
import { roleLabel } from '../lib/taskFlow';
import { useI18n } from '../preferences/PreferencesContext';

type BreakdownTab = 'period' | 'department' | 'section' | 'project' | 'user';

const MAX_DAY_RANGE = 366;
const MAX_LONG_RANGE = 1825;

function exportFallbackName(format: 'xlsx' | 'pdf'): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `beichen-report-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}.${format}`;
}

export function ReportsPage() {
  const { t, locale } = useI18n();
  const toast = useToast();
  const rolesQuery = useRoles();
  const roleOptions = rolesQuery.data ?? [];
  const today = todayStr();

  const granularities: { value: ReportGranularity; label: string }[] = [
    { value: 'day', label: t('按日') },
    { value: 'month', label: t('按月') },
    { value: 'year', label: t('按年') },
    { value: 'custom', label: t('自由日期') },
  ];

  const [granularity, setGranularity] = useState<ReportGranularity>('day');
  const initialRange = buildDefaultReportRange('day', today);
  const [from, setFrom] = useState(initialRange.from);
  const [to, setTo] = useState(initialRange.to);
  const [departmentId, setDepartmentId] = useState<number | ''>('');
  const [sectionId, setSectionId] = useState<number | ''>('');
  const [selectedUser, setSelectedUser] = useState<UserOption | null>(null);
  const [projectId, setProjectId] = useState<number | ''>('');
  const [role, setRole] = useState('');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [assigneeKeyword, setAssigneeKeyword] = useState('');
  const [departmentKeyword, setDepartmentKeyword] = useState('');
  const [breakdown, setBreakdown] = useState<BreakdownTab>('period');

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

  const rangeError = useMemo(() => {
    if (!from || !to) return t('请选择开始日期和结束日期。');
    if (from > to) return t('开始日期不能晚于结束日期，请调整时间范围。');
    const days = daysBetween(from, to);
    if ((granularity === 'day' || granularity === 'custom') && days + 1 > MAX_DAY_RANGE) {
      return t('按日 / 自由日期查询范围不能超过 366 天，请缩小日期范围或改为按月 / 按年。');
    }
    if ((granularity === 'month' || granularity === 'year') && days + 1 > MAX_LONG_RANGE) {
      return t('按月 / 按年查询范围不能超过 1825 天（约 5 年），请缩小日期范围。');
    }
    return '';
  }, [from, to, granularity, t]);

  const params = useMemo<ReportParams>(
    () => ({
      granularity,
      from,
      to,
      departmentId,
      sectionId,
      userId: selectedUser?.id ?? '',
      role,
      projectId,
      assigneeKeyword: assigneeKeyword.trim() || undefined,
      departmentKeyword: departmentKeyword.trim() || undefined,
    }),
    [granularity, from, to, departmentId, sectionId, selectedUser, role, projectId, assigneeKeyword, departmentKeyword],
  );

  const reportQuery = useQuery({
    queryKey: ['reports', 'overview', params],
    queryFn: () => reportsApi.overview(params),
    enabled: !rangeError,
    placeholderData: keepPreviousData,
  });

  const data = reportQuery.data;

  const exportMutation = useMutation({
    mutationFn: async (format: 'xlsx' | 'pdf') => {
      const name = await downloadFile(
        reportsApi.exportPath(params, format, locale),
        exportFallbackName(format),
      );
      return { format, name };
    },
    onSuccess: ({ name }) => toast.success(t('导出成功，已开始下载：{name}', { name })),
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const handleGranularity = (next: ReportGranularity) => {
    setGranularity(next);
    const range = buildDefaultReportRange(next, today);
    setFrom(range.from);
    setTo(range.to);
  };

  const handleDepartment = (value: string) => {
    const nextDept = value ? Number(value) : '';
    setDepartmentId(nextDept);
    setSectionId('');
    if (selectedUser && nextDept !== '' && selectedUser.departmentId !== nextDept) setSelectedUser(null);
  };

  const handleSection = (value: string) => {
    const nextSection = value ? Number(value) : '';
    setSectionId(nextSection);
    if (selectedUser && nextSection !== '' && selectedUser.sectionId !== nextSection) setSelectedUser(null);
  };

  const periodLabel = (bucket: { startDate: string; endDate: string; label: string }) =>
    formatPeriodLabel(bucket.startDate, bucket.endDate, data?.granularity ?? granularity, locale) || bucket.label;

  const resetRange = () => {
    const range = buildDefaultReportRange(granularity, today);
    setFrom(range.from);
    setTo(range.to);
  };

  const advancedCount =
    (assigneeKeyword.trim() ? 1 : 0) + (departmentKeyword.trim() ? 1 : 0);

  const clearAdvanced = () => {
    setAssigneeKeyword('');
    setDepartmentKeyword('');
  };

  const clearFilters = () => {
    setDepartmentId('');
    setSectionId('');
    setSelectedUser(null);
    setProjectId('');
    setRole('');
    clearAdvanced();
    resetRange();
  };

  const filtersActive = Boolean(
    departmentId !== '' || sectionId !== '' || selectedUser || role || projectId !== '' || advancedCount > 0,
  );
  const exporting = exportMutation.isPending ? exportMutation.variables : null;
  const exportDisabled = Boolean(rangeError) || !data || exportMutation.isPending;

  const breakdownTabs: { id: BreakdownTab; label: string; count: number }[] = [
    { id: 'period', label: t('按周期'), count: data?.buckets.length ?? 0 },
    { id: 'department', label: t('按部门'), count: data?.departments.length ?? 0 },
    { id: 'section', label: t('按科室'), count: data?.sections.length ?? 0 },
    { id: 'project', label: t('按项目'), count: data?.projects.length ?? 0 },
    { id: 'user', label: t('按成员'), count: data?.users.length ?? 0 },
  ];

  return (
    <div className="page reports-page">
      <PageHeader
        title={t('系统报表')}
        description={t('按部门、科室、项目、人员、角色筛选，按日 / 按月 / 按年或自由选择日期查看任务与工时图表与明细，并一键导出 Excel 或 PDF。')}
        actions={
          <div className="report-export-actions">
            <Button
              variant="primary"
              icon={<FileSpreadsheet size={16} />}
              loading={exporting === 'xlsx'}
              disabled={exportDisabled}
              onClick={() => exportMutation.mutate('xlsx')}
            >
              {t('导出 Excel')}
            </Button>
            <Button
              variant="secondary"
              icon={<FileText size={16} />}
              loading={exporting === 'pdf'}
              disabled={exportDisabled}
              onClick={() => exportMutation.mutate('pdf')}
            >
              {t('导出 PDF')}
            </Button>
          </div>
        }
      />

      <section className="panel report-filters" aria-label={t('报表筛选条件')}>
        <div className="report-filter-row">
          <div className="segmented" role="group" aria-label={t('报表时间粒度')}>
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
          <select
            className="select filter-select"
            value={sectionId}
            onChange={(event) => handleSection(event.target.value)}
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
          <UserPicker
            value={selectedUser}
            onChange={setSelectedUser}
            placeholder={t('人员：输入姓名/账号搜索')}
            className="filter-picker"
            ariaLabel={t('按人员筛选')}
            departmentId={departmentId}
            sectionId={sectionId}
            allowClear
          />
          <select
            className="select filter-select"
            value={role}
            onChange={(event) => setRole(event.target.value)}
            aria-label={t('按角色筛选')}
          >
            <option value="">{t('全部角色')}</option>
            {roleOptions.map((item) => (
              <option key={item.code} value={item.code}>
                {roleLabel(item.code, item.name)}
                {item.active ? '' : `（${t('已停用')}）`}
              </option>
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
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              {t('清空筛选')}
            </Button>
          )}
          <span className="report-filter-note">
            {t('任务按截止日期归集，工时按日志日期归集')}
          </span>
        </div>
        {advancedOpen && (
          <div className="advanced-panel" aria-label={t('系统报表高级查询条件')}>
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
                <span className="field-label">{t('成员姓名 / 账号（模糊）')}</span>
                <input
                  className="input"
                  value={assigneeKeyword}
                  onChange={(event) => setAssigneeKeyword(event.target.value)}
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
        {rangeError && (
          <p className="inline-error report-range-error" role="alert">
            <AlertCircle size={14} aria-hidden="true" /> {rangeError}
            <button type="button" className="link-btn" onClick={resetRange}>
              {t('恢复默认范围')}
            </button>
          </p>
        )}
      </section>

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
      ) : reportQuery.isLoading ? (
        <LoadingPane label={t('正在生成报表…')} />
      ) : reportQuery.isError ? (
        <div className="panel">
          <ErrorPane message={getErrorMessage(reportQuery.error)} onRetry={() => void reportQuery.refetch()} />
        </div>
      ) : data ? (
        <>
          <section className="report-kpis" aria-label={t('报表汇总指标')}>
            <div className="report-kpi report-kpi-lead">
              <span className="report-kpi-label">{t('筛选范围')}</span>
              <span className="report-kpi-range">
                {data.from} {t('至')} {data.to}
              </span>
              <span className="report-kpi-sub">
                {granularities.find((item) => item.value === data.granularity)?.label ?? data.granularity}
                {data.granularity === 'custom'
                  ? ` · ${t('自由日期，按日展示')}`
                  : ` · ${t('{count} 个周期', { count: data.buckets.length })}`}
              </span>
            </div>
            <div className="report-kpi">
              <span className="report-kpi-label">{t('任务总数')}</span>
              <span className="report-kpi-value">{data.summary.taskCount}</span>
              <span className="report-kpi-sub">
                {t('已完成 {count} 项', { count: data.summary.completedTaskCount })}
              </span>
            </div>
            <div className="report-kpi">
              <span className="report-kpi-label">{t('计划工时')}</span>
              <span className="report-kpi-value report-kpi-planned">
                {formatHours(data.summary.plannedHours)}
                <small>h</small>
              </span>
              <span className="report-kpi-sub">{t('按任务截止日期归集')}</span>
            </div>
            <div className="report-kpi">
              <span className="report-kpi-label">{t('实际工时')}</span>
              <span className="report-kpi-value report-kpi-actual">
                {formatHours(data.summary.actualHours)}
                <small>h</small>
              </span>
              <span className="report-kpi-sub">{t('按工时日志日期归集')}</span>
            </div>
            <div className="report-kpi">
              <span className="report-kpi-label">{t('工时记录')}</span>
              <span className="report-kpi-value">{data.summary.logCount}</span>
              <span className="report-kpi-sub">
                {t('参与成员 {count} 人', { count: data.summary.userCount })}
              </span>
            </div>
          </section>

          <section className="panel chart-panel report-chart-panel" aria-label={t('任务与工时趋势图')}>
            <header className="panel-head">
              <div>
                <h2 className="panel-title">
                  <BarChart3 size={16} aria-hidden="true" /> {t('任务与工时趋势')}
                </h2>
                <p className="panel-sub">
                  {t('上方折线：计划工时 vs 实际工时（小时）；下方柱形：任务数量（项）')}
                  {reportQuery.isFetching ? ` · ${t('正在更新…')}` : ''}
                </p>
              </div>
              <span className="panel-badge">
                {t('生成于 {time}', { time: formatDateTime(data.generatedAt) })}
              </span>
            </header>
            <TrendChart data={data.buckets} granularity={data.granularity} />
          </section>

          <section className="panel report-breakdown" aria-label={t('报表明细')}>
            <div className="report-breakdown-tabs" role="tablist" aria-label={t('报表明细维度')}>
              {breakdownTabs.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={breakdown === item.id}
                  className={`report-breakdown-tab ${breakdown === item.id ? 'is-active' : ''}`}
                  onClick={() => setBreakdown(item.id)}
                >
                  {item.id === 'period' && <Table2 size={14} aria-hidden="true" />}
                  {item.id === 'department' && <Building2 size={14} aria-hidden="true" />}
                  {item.id === 'section' && <Layers size={14} aria-hidden="true" />}
                  {item.id === 'project' && <Briefcase size={14} aria-hidden="true" />}
                  {item.id === 'user' && <UsersRound size={14} aria-hidden="true" />}
                  <span>{item.label}</span>
                  <span className="report-tab-count">{item.count}</span>
                </button>
              ))}
            </div>

            {breakdown === 'period' && (
              <div className="table-scroll report-table-scroll">
                {data.buckets.length === 0 ? (
                  <EmptyState compact title={t('所选范围内暂无周期数据')} />
                ) : (
                  <table className="data-table report-table">
                    <thead>
                      <tr>
                        <th>{t('周期')}</th>
                        <th>{t('起止日期')}</th>
                        <th className="num">{t('任务数')}</th>
                        <th className="num">{t('已完成')}</th>
                        <th className="num">{t('计划工时')}</th>
                        <th className="num">{t('实际工时')}</th>
                        <th className="num">{t('工时记录')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.buckets.map((bucket) => (
                        <tr key={bucket.key}>
                          <td>{periodLabel(bucket)}</td>
                          <td className="cell-muted">
                            {bucket.startDate === bucket.endDate
                              ? bucket.startDate
                              : `${bucket.startDate} ${t('至')} ${bucket.endDate}`}
                          </td>
                          <td className="num">{bucket.taskCount}</td>
                          <td className="num">{bucket.completedTaskCount}</td>
                          <td className="num">{formatHours(bucket.plannedHours)}h</td>
                          <td className="num">{formatHours(bucket.actualHours)}h</td>
                          <td className="num cell-muted">{bucket.logCount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {breakdown === 'department' && (
              <div className="table-scroll report-table-scroll">
                {data.departments.length === 0 ? (
                  <EmptyState compact title={t('所选范围内暂无部门数据')} />
                ) : (
                  <table className="data-table report-table">
                    <thead>
                      <tr>
                        <th>{t('部门')}</th>
                        <th className="num">{t('参与成员')}</th>
                        <th className="num">{t('任务数')}</th>
                        <th className="num">{t('已完成')}</th>
                        <th className="num">{t('计划工时')}</th>
                        <th className="num">{t('实际工时')}</th>
                        <th className="num">{t('工时记录')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.departments.map((row) => (
                        <tr key={row.departmentId}>
                          <td>{row.departmentName}</td>
                          <td className="num">{row.userCount}</td>
                          <td className="num">{row.taskCount}</td>
                          <td className="num">{row.completedTaskCount}</td>
                          <td className="num">{formatHours(row.plannedHours)}h</td>
                          <td className="num">{formatHours(row.actualHours)}h</td>
                          <td className="num cell-muted">{row.logCount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {breakdown === 'section' && (
              <div className="table-scroll report-table-scroll">
                {data.sections.length === 0 ? (
                  <EmptyState compact title={t('所选范围内暂无科室数据')} />
                ) : (
                  <table className="data-table report-table">
                    <thead>
                      <tr>
                        <th>{t('科室')}</th>
                        <th>{t('所属部门')}</th>
                        <th className="num">{t('参与成员')}</th>
                        <th className="num">{t('任务数')}</th>
                        <th className="num">{t('已完成')}</th>
                        <th className="num">{t('计划工时')}</th>
                        <th className="num">{t('实际工时')}</th>
                        <th className="num">{t('工时记录')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.sections.map((row) => (
                        <tr key={row.sectionId}>
                          <td>{row.sectionName}</td>
                          <td className="cell-muted">{row.departmentName}</td>
                          <td className="num">{row.userCount}</td>
                          <td className="num">{row.taskCount}</td>
                          <td className="num">{row.completedTaskCount}</td>
                          <td className="num">{formatHours(row.plannedHours)}h</td>
                          <td className="num">{formatHours(row.actualHours)}h</td>
                          <td className="num cell-muted">{row.logCount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {breakdown === 'project' && (
              <div className="table-scroll report-table-scroll">
                {data.projects.length === 0 ? (
                  <EmptyState compact title={t('所选范围内暂无项目数据')} />
                ) : (
                  <table className="data-table report-table">
                    <thead>
                      <tr>
                        <th>{t('客户名称')}</th>
                        <th>{t('项目代号')}</th>
                        <th>{t('项目编号')}</th>
                        <th className="num">{t('参与成员')}</th>
                        <th className="num">{t('任务数')}</th>
                        <th className="num">{t('已完成')}</th>
                        <th className="num">{t('计划工时')}</th>
                        <th className="num">{t('实际工时')}</th>
                        <th className="num">{t('工时记录')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.projects.map((row) => (
                        <tr key={row.projectId}>
                          <td>{row.customerName}</td>
                          <td className="cell-muted">{row.projectCode}</td>
                          <td className="cell-muted">{row.projectNumber}</td>
                          <td className="num">{row.userCount}</td>
                          <td className="num">{row.taskCount}</td>
                          <td className="num">{row.completedTaskCount}</td>
                          <td className="num">{formatHours(row.plannedHours)}h</td>
                          <td className="num">{formatHours(row.actualHours)}h</td>
                          <td className="num cell-muted">{row.logCount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {breakdown === 'user' && (
              <div className="table-scroll report-table-scroll">
                {data.users.length === 0 ? (
                  <EmptyState compact title={t('所选范围内暂无成员工时或任务数据')} />
                ) : (
                  <table className="data-table report-table">
                    <thead>
                      <tr>
                        <th>{t('成员')}</th>
                        <th>{t('部门')}</th>
                        <th>{t('科室')}</th>
                        <th>{t('角色')}</th>
                        <th className="num">{t('任务数')}</th>
                        <th className="num">{t('已完成')}</th>
                        <th className="num">{t('计划工时')}</th>
                        <th className="num">{t('实际工时')}</th>
                        <th className="num">{t('工时记录')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.users.map((row) => (
                        <tr key={row.userId}>
                          <td>
                            <span className="cell-person">
                              <Avatar name={row.userName} id={row.userId} size="sm" />
                              {row.userName}
                            </span>
                          </td>
                          <td className="cell-muted">{row.departmentName}</td>
                          <td className="cell-muted">{row.sectionName ?? '—'}</td>
                          <td>
                            <span className={rolePillClass(roleOptions, row.role)}>{roleNameOf(roleOptions, row.role)}</span>
                          </td>
                          <td className="num">{row.taskCount}</td>
                          <td className="num">{row.completedTaskCount}</td>
                          <td className="num">{formatHours(row.plannedHours)}h</td>
                          <td className="num">{formatHours(row.actualHours)}h</td>
                          <td className="num cell-muted">{row.logCount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </section>

          <p className="report-footnote">
            {t('导出的 Excel 包含汇总、周期趋势、按部门、按科室、按项目、按成员、任务明细、工时明细 8 个工作表；PDF 为 A4 横向报告。导出内容与当前筛选条件一致。')}
          </p>
        </>
      ) : null}
    </div>
  );
}
