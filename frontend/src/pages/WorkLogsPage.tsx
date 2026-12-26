import { useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, ChevronDown, ChevronUp, Clock3, Edit3, Plus, RotateCcw, Search, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { getErrorMessage } from '../api/client';
import { departmentsApi, projectsApi, workLogsApi } from '../api/endpoints';
import type { CurrentUser, UserOption, WorkLog } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useToast } from '../components/Toast';
import { Avatar, Button, EmptyState, ErrorPane, LoadingPane, PageHeader, Pagination } from '../components/ui';
import { UserPicker } from '../components/UserPicker';
import { WorkLogFormModal } from '../components/WorkLogFormModal';
import { firstDayOfMonth, formatDateCN, formatHours, todayStr } from '../lib/date';
import { formatProjectLabel } from '../lib/project';
import { useDebouncedValue } from '../lib/hooks';
import { resolveRoleLevel } from '../lib/taskFlow';
import { invalidateAfterWorkLogChange } from '../lib/invalidation';
import { useI18n } from '../preferences/PreferencesContext';

const PAGE_SIZE = 15;

function toUserOption(user: CurrentUser): UserOption {
  return {
    id: user.id,
    username: user.username,
    name: user.name,
    departmentId: user.departmentId,
    departmentName: user.departmentName,
    sectionId: user.sectionId,
    sectionName: user.sectionName,
    role: user.role,
  };
}

export function WorkLogsPage() {
  const { user } = useAuth();
  const { t } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const today = todayStr();
  const defaultFrom = firstDayOfMonth(today);
  const selfOption = useMemo(() => (user ? toUserOption(user) : null), [user]);

  const [selectedUser, setSelectedUser] = useState<UserOption | null>(selfOption);
  const [keyword, setKeyword] = useState('');
  const keywordDebounced = useDebouncedValue(keyword.trim(), 300);
  const [departmentId, setDepartmentId] = useState<number | ''>('');
  const [sectionId, setSectionId] = useState<number | ''>('');
  const [projectId, setProjectId] = useState<number | ''>('');
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(today);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [userKeyword, setUserKeyword] = useState('');
  const userKeywordDebounced = useDebouncedValue(userKeyword.trim(), 300);
  const [departmentKeyword, setDepartmentKeyword] = useState('');
  const departmentKeywordDebounced = useDebouncedValue(departmentKeyword.trim(), 300);
  const [hoursMin, setHoursMin] = useState('');
  const [hoursMax, setHoursMax] = useState('');
  const [page, setPage] = useState(1);

  const [formState, setFormState] = useState<{ open: boolean; log: WorkLog | null }>({ open: false, log: null });
  const [deleteTarget, setDeleteTarget] = useState<WorkLog | null>(null);
  const [deleteError, setDeleteError] = useState('');

  const userId: number | '' = selectedUser?.id ?? '';

  const queryFilters = useMemo<{
    userId: number | '';
    keyword: string;
    departmentId: number | '';
    sectionId: number | '';
    projectId: number | '';
    from: string;
    to: string;
    userKeyword: string;
    departmentKeyword: string;
    hoursMin: number | '';
    hoursMax: number | '';
  }>(
    () => ({
      userId,
      keyword: keywordDebounced,
      departmentId,
      sectionId,
      projectId,
      from,
      to,
      userKeyword: userKeywordDebounced,
      departmentKeyword: departmentKeywordDebounced,
      hoursMin: hoursMin === '' ? '' : Number(hoursMin),
      hoursMax: hoursMax === '' ? '' : Number(hoursMax),
    }),
    [userId, keywordDebounced, departmentId, sectionId, projectId, from, to, userKeywordDebounced, departmentKeywordDebounced, hoursMin, hoursMax],
  );

  useEffect(() => {
    setPage(1);
  }, [queryFilters]);

  const departmentsQuery = useQuery({
    queryKey: ['departments'],
    queryFn: () => departmentsApi.list(),
    staleTime: 300_000,
  });
  const sectionsQuery = useQuery({
    queryKey: ['sections', departmentId || 'all'],
    queryFn: () => departmentsApi.sections(departmentId || undefined),
    staleTime: 120_000,
  });
  const projectsQuery = useQuery({
    queryKey: ['projects', 'all'],
    queryFn: () => projectsApi.list(true),
    staleTime: 120_000,
  });
  const projects = projectsQuery.data ?? [];

  const rangeInvalid = Boolean(from && to && from > to);

  const logsQuery = useQuery({
    queryKey: ['work-logs', 'list', { page, ...queryFilters }],
    queryFn: () => workLogsApi.list({ page, pageSize: PAGE_SIZE, ...queryFilters }),
    enabled: !rangeInvalid,
    placeholderData: keepPreviousData,
  });

  const deleteMutation = useMutation({
    mutationFn: (log: WorkLog) => workLogsApi.remove(log.id),
    onSuccess: (_data, log) => {
      toast.success(t('工时记录已删除，任务实际工时已重新汇总'));
      setDeleteTarget(null);
      setDeleteError('');
      invalidateAfterWorkLogChange(queryClient, log.taskId);
      if (page > 1 && logsQuery.data && logsQuery.data.items.length === 1) setPage((current) => current - 1);
    },
    onError: (error) => setDeleteError(getErrorMessage(error)),
  });

  const items = logsQuery.data?.items ?? [];
  const groups = useMemo(() => {
    const map = new Map<string, WorkLog[]>();
    for (const item of items) {
      const list = map.get(item.logDate) ?? [];
      list.push(item);
      map.set(item.logDate, list);
    }
    return Array.from(map.entries());
  }, [items]);

  const advancedCount =
    (userKeyword.trim() ? 1 : 0) +
    (departmentKeyword.trim() ? 1 : 0) +
    (hoursMin !== '' ? 1 : 0) +
    (hoursMax !== '' ? 1 : 0);

  const hasFilters = Boolean(
    userId !== user?.id || keyword || departmentId !== '' || sectionId !== '' || projectId !== '' || from !== defaultFrom || to !== today || advancedCount > 0,
  );

  const clearAdvanced = () => {
    setUserKeyword('');
    setDepartmentKeyword('');
    setHoursMin('');
    setHoursMax('');
  };

  const resetFilters = () => {
    setSelectedUser(selfOption);
    setKeyword('');
    setDepartmentId('');
    setSectionId('');
    setProjectId('');
    setFrom(defaultFrom);
    setTo(today);
    clearAdvanced();
  };

  const handleDepartmentChange = (value: string) => {
    setDepartmentId(value ? Number(value) : '');
    setSectionId('');
  };

  const openCreate = () => setFormState({ open: true, log: null });

  return (
    <div className="page worklogs-page">
      <PageHeader
        title={t('工时日志')}
        description={t('工时唯一真相源。每条记录都会实时汇总到任务实际工时与敏捷看板，并进入日 / 周 / 月工时汇总。支持按任务、备注、成员、部门、科室模糊查询。')}
        actions={
          <Button variant="primary" icon={<Plus size={16} />} onClick={openCreate}>
            {t('填报工时')}
          </Button>
        }
      />

      <div className="filter-bar worklogs-filter-bar" role="search" aria-label={t('工时筛选')}>
        <label className="filter-search">
          <Search size={15} aria-hidden="true" />
          <input
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder={t('模糊搜索任务、备注、成员、部门、科室')}
            aria-label={t('模糊搜索工时')}
          />
        </label>
        <UserPicker
          value={selectedUser}
          onChange={setSelectedUser}
          placeholder={t('成员：输入姓名/账号搜索')}
          className="filter-picker"
          ariaLabel={t('按成员筛选')}
          allowClear
        />
        <select
          className="select filter-select"
          value={departmentId}
          onChange={(event) => handleDepartmentChange(event.target.value)}
          aria-label={t('按部门筛选')}
        >
          <option value="">{t('全部部门')}</option>
          {(departmentsQuery.data ?? []).map((dept) => (
            <option key={dept.id} value={dept.id}>
              {dept.name}
            </option>
          ))}
        </select>
        <select
          className="select filter-select"
          value={sectionId}
          onChange={(event) => setSectionId(event.target.value ? Number(event.target.value) : '')}
          aria-label={t('按科室筛选')}
        >
          <option value="">{t('全部科室')}</option>
          {(sectionsQuery.data ?? []).map((section) => (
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
        <div className="filter-date-range">
          <input
            className="input filter-date"
            type="date"
            value={from}
            max={to || undefined}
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
        {hasFilters && (
          <Button variant="ghost" size="sm" icon={<RotateCcw size={14} />} onClick={resetFilters}>
            {t('重置筛选')}
          </Button>
        )}
        <span className="filter-count">
          {logsQuery.data ? t('共 {count} 条', { count: logsQuery.data.total }) : ''}
        </span>
      </div>

      {advancedOpen && (
        <div className="advanced-panel" aria-label={t('工时日志高级查询条件')}>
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
            <label className="field">
              <span className="field-label">{t('最小工时（小时）')}</span>
              <input
                className="input"
                type="number"
                min={0}
                max={24}
                step={0.25}
                value={hoursMin}
                onChange={(event) => setHoursMin(event.target.value)}
                placeholder="0"
              />
            </label>
            <label className="field">
              <span className="field-label">{t('最大工时（小时）')}</span>
              <input
                className="input"
                type="number"
                min={0}
                max={24}
                step={0.25}
                value={hoursMax}
                onChange={(event) => setHoursMax(event.target.value)}
                placeholder="24"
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

      {rangeInvalid ? (
        <div className="panel">
          <EmptyState
            icon={<CalendarDays size={24} aria-hidden="true" />}
            title={t('日期范围需要调整')}
            description={t('开始日期不能晚于结束日期，请修改后再查看。')}
            action={
              <Button variant="secondary" onClick={resetFilters}>
                {t('恢复默认范围')}
              </Button>
            }
          />
        </div>
      ) : logsQuery.isLoading ? (
        <LoadingPane label={t('正在加载工时记录…')} />
      ) : logsQuery.isError ? (
        <ErrorPane message={getErrorMessage(logsQuery.error)} onRetry={() => void logsQuery.refetch()} />
      ) : items.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={<Clock3 size={24} aria-hidden="true" />}
            title={t('这段时间还没有工时记录')}
            description={
              hasFilters
                ? t('换一组筛选条件，或清空筛选查看全部记录。')
                : t('记录今天做了什么，任务实际工时与敏捷看板上的工时账本就会自动更新。')
            }
            action={
              <Button variant="primary" icon={<Plus size={16} />} onClick={openCreate}>
                {t('填报工时')}
              </Button>
            }
          />
        </div>
      ) : (
        <>
          <div className={`log-groups ${logsQuery.isFetching ? 'is-refreshing' : ''}`}>
            {groups.map(([date, logs]) => {
              const dayTotal = logs.reduce((sum, log) => sum + log.hours, 0);
              return (
                <section key={date} className="log-day" aria-label={t('{date} 的工时记录', { date })}>
                  <header className="log-day-head">
                    <div className="log-day-date">
                      <CalendarDays size={15} aria-hidden="true" />
                      <span>{formatDateCN(date, { weekday: true })}</span>
                    </div>
                    <span className="log-day-total">
                      {t('本页小计 {hours}h · {count} 条', { hours: formatHours(dayTotal), count: logs.length })}
                    </span>
                  </header>
                  <ul className="log-list">
                    {logs.map((log) => {
                      const editable = log.userId === user?.id || resolveRoleLevel(user) === 'admin';
                      const org = [log.departmentName, log.sectionName].filter(Boolean).join(' · ');
                      const projectLabel = formatProjectLabel({
                        customerName: log.projectCustomerName,
                        projectCode: log.projectCode,
                        projectNumber: log.projectNumber,
                      });
                      return (
                        <li key={log.id} className="log-row">
                          <div className="log-main">
                            <p className="log-task">{log.taskTitle}</p>
                            {projectLabel && <p className="log-project">{t('项目')}：{projectLabel}</p>}
                            {log.note ? (
                              <p className="log-note">{log.note}</p>
                            ) : (
                              <p className="log-note log-note-empty">{t('未填写备注')}</p>
                            )}
                          </div>
                          <div className="log-person">
                            <Avatar name={log.userName} id={log.userId} size="sm" />
                            <span className="log-person-text">
                              <span>{log.userName}</span>
                              {org && <span className="log-person-meta">{org}</span>}
                            </span>
                          </div>
                          <span className="log-hours">
                            {formatHours(log.hours)}
                            <small>h</small>
                          </span>
                          <div className="log-actions">
                            {editable && (
                              <>
                                <button
                                  type="button"
                                  className="row-action"
                                  title={t('修改工时')}
                                  aria-label={t('修改「{title}」在 {date} 的工时记录', { title: log.taskTitle, date: log.logDate })}
                                  onClick={() => setFormState({ open: true, log })}
                                >
                                  <Edit3 size={15} />
                                </button>
                                <button
                                  type="button"
                                  className="row-action row-action-danger"
                                  title={t('删除工时')}
                                  aria-label={t('删除「{title}」在 {date} 的工时记录', { title: log.taskTitle, date: log.logDate })}
                                  onClick={() => {
                                    setDeleteError('');
                                    setDeleteTarget(log);
                                  }}
                                >
                                  <Trash2 size={15} />
                                </button>
                              </>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={logsQuery.data?.total ?? 0}
            onPageChange={setPage}
          />
        </>
      )}

      <WorkLogFormModal
        open={formState.open}
        log={formState.log}
        onClose={() => setFormState({ open: false, log: null })}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        title={t('删除工时记录')}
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
          if (deleteTarget) deleteMutation.mutate(deleteTarget);
        }}
      >
        <p className="confirm-text">
          {t('确定删除 {date} 的这条工时记录吗？删除后任务实际工时、敏捷看板与汇总会同步重算。', {
            date: deleteTarget?.logDate ?? '',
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
