import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronDown,
  ChevronUp,
  Edit3,
  KeyRound,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  UsersRound,
  X,
} from 'lucide-react';
import { getErrorMessage } from '../api/client';
import { departmentsApi, projectsApi, usersApi } from '../api/endpoints';
import type { Role, User, UserBatchChanges, UserOption } from '../api/types';
import { Modal } from '../components/Modal';
import { PasswordResetModal } from '../components/PasswordResetModal';
import { useToast } from '../components/Toast';
import { UserFormModal } from '../components/UserFormModal';
import { UserPicker } from '../components/UserPicker';
import { Avatar, Button, EmptyState, ErrorPane, Field, LoadingPane, PageHeader, Pagination } from '../components/ui';
import { useDebouncedValue } from '../lib/hooks';
import { invalidateUsers } from '../lib/invalidation';
import { formatProjectLabel } from '../lib/project';
import { activeRoles, roleNameOf, rolePillClass, useRoles } from '../lib/roles';
import { roleLabel } from '../lib/taskFlow';
import { useI18n } from '../preferences/PreferencesContext';

const PAGE_SIZE = 12;

export function TeamPage() {
  const { t } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const rolesQuery = useRoles();
  const roleOptions = rolesQuery.data ?? [];
  const [keyword, setKeyword] = useState('');
  const keywordDebounced = useDebouncedValue(keyword.trim(), 300);
  const [departmentId, setDepartmentId] = useState<number | ''>('');
  const [sectionId, setSectionId] = useState<number | ''>('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState<'active' | 'inactive' | 'all'>('all');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [directLeader, setDirectLeader] = useState<UserOption | null>(null);
  const [indirectLeader, setIndirectLeader] = useState<UserOption | null>(null);
  const [projectId, setProjectId] = useState<number | ''>('');
  const [page, setPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [allFilteredIds, setAllFilteredIds] = useState<number[] | null>(null);
  const [idsLoading, setIdsLoading] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);
  const [formState, setFormState] = useState<{ open: boolean; target: User | null }>({ open: false, target: null });
  const [passwordTarget, setPasswordTarget] = useState<User | null>(null);

  const filters = useMemo(
    () => ({
      keyword: keywordDebounced,
      departmentId,
      sectionId,
      role,
      status,
      projectId,
      directLeaderId: directLeader?.id ?? ('' as const),
      indirectLeaderId: indirectLeader?.id ?? ('' as const),
    }),
    [keywordDebounced, departmentId, sectionId, role, status, projectId, directLeader, indirectLeader],
  );

  useEffect(() => {
    setPage(1);
  }, [filters]);

  useEffect(() => {
    setSelectedIds([]);
    setAllFilteredIds(null);
  }, [filters]);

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

  const usersQuery = useQuery({
    queryKey: ['users', 'search', { page, ...filters }],
    queryFn: () => usersApi.search({ ...filters, page, pageSize: PAGE_SIZE }),
    placeholderData: keepPreviousData,
  });

  const users = usersQuery.data?.items ?? [];
  const total = usersQuery.data?.total ?? 0;

  const advancedCount =
    (directLeader ? 1 : 0) + (indirectLeader ? 1 : 0) + (projectId !== '' ? 1 : 0);

  const hasFilters = Boolean(
    keyword || departmentId !== '' || sectionId !== '' || role || status !== 'all' || advancedCount > 0,
  );

  const clearAdvanced = () => {
    setDirectLeader(null);
    setIndirectLeader(null);
    setProjectId('');
  };

  const clearFilters = () => {
    setKeyword('');
    setDepartmentId('');
    setSectionId('');
    setRole('');
    setStatus('all');
    clearAdvanced();
  };

  const handleDepartmentChange = (value: string) => {
    setDepartmentId(value ? Number(value) : '');
    setSectionId('');
  };

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const pageIds = users.map((item) => item.id);
  const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selectedSet.has(id));
  const allFilteredSelected =
    allFilteredIds !== null && allFilteredIds.length > 0 && allFilteredIds.every((id) => selectedSet.has(id));

  const toggleRow = (id: number) => {
    setSelectedIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  };

  const togglePage = () => {
    setSelectedIds((current) => {
      if (allPageSelected) return current.filter((id) => !pageIds.includes(id));
      return Array.from(new Set([...current, ...pageIds]));
    });
  };

  const fetchAllFilteredIds = async (): Promise<number[]> => {
    if (allFilteredIds) return allFilteredIds;
    setIdsLoading(true);
    try {
      const ids = await usersApi.searchIds({
        keyword: keywordDebounced,
        departmentId,
        sectionId,
        role,
        status,
        projectId,
        directLeaderId: directLeader?.id ?? '',
        indirectLeaderId: indirectLeader?.id ?? '',
      });
      setAllFilteredIds(ids);
      return ids;
    } finally {
      setIdsLoading(false);
    }
  };

  const selectAllFiltered = async () => {
    try {
      const ids = await fetchAllFilteredIds();
      setSelectedIds(ids);
      toast.info(t('已选择当前筛选结果全部 {count} 人', { count: ids.length }));
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };

  const invertSelection = async () => {
    try {
      const ids = await fetchAllFilteredIds();
      setSelectedIds((current) => {
        const currentSet = new Set(current);
        return ids.filter((id) => !currentSet.has(id));
      });
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };

  return (
    <div className="page team-page">
      <PageHeader
        title={t('成员管理')}
        description={t('维护研发中心成员、部门、科室、角色与 N+1 直接领导 / N+2 间接领导，支持按查询结果批量选择和反选后批量修改配置；管理员可修改或复位任意成员密码。')}
        actions={
          <Button
            variant="primary"
            icon={<Plus size={16} />}
            onClick={() => setFormState({ open: true, target: null })}
          >
            {t('新增成员')}
          </Button>
        }
      />

      <div className="role-strip" aria-label={t('角色权限说明')}>
        {roleOptions
          .filter((item) => item.active)
          .map((item) => (
            <div key={item.code} className="role-strip-item">
              <span className={rolePillClass(roleOptions, item.code)}>{roleLabel(item.code, item.name)}</span>
              <span className="role-strip-desc">
                {item.level === 'admin'
                  ? t('全部部门任务、成员账号、密码修改/复位、系统配置与角色配置、全量刷新')
                  : item.level === 'manager'
                    ? t('本部门任务创建 / 改派 / 流转，本部门看板刷新')
                    : t('仅操作自己负责的任务与工时，可查看全员看板')}
              </span>
            </div>
          ))}
      </div>

      <div className="filter-bar team-filter-bar" role="search" aria-label={t('成员筛选')}>
        <label className="filter-search">
          <Search size={15} aria-hidden="true" />
          <input
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder={t('模糊搜索姓名、账号、部门、科室')}
            aria-label={t('搜索成员')}
          />
        </label>
        <select
          className="select filter-select"
          value={departmentId}
          onChange={(event) => handleDepartmentChange(event.target.value)}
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
        <select
          className="select filter-select"
          value={status}
          onChange={(event) => setStatus(event.target.value as 'active' | 'inactive' | 'all')}
          aria-label={t('按账号状态筛选')}
        >
          <option value="all">{t('全部状态')}</option>
          <option value="active">{t('启用中')}</option>
          <option value="inactive">{t('已停用')}</option>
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
        {hasFilters && (
          <Button variant="ghost" size="sm" icon={<X size={14} />} onClick={clearFilters}>
            {t('清空筛选')}
          </Button>
        )}
        <span className="filter-count">
          {usersQuery.data ? t('共 {count} 人', { count: usersQuery.data.total }) : ''}
        </span>
      </div>

      {advancedOpen && (
        <div className="advanced-panel" aria-label={t('成员管理高级查询条件')}>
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
            <div className="field">
              <span className="field-label">{t('直接领导（N+1）')}</span>
              <UserPicker
                value={directLeader}
                onChange={setDirectLeader}
                placeholder={t('输入姓名/账号搜索直接领导')}
                ariaLabel={t('按直接领导筛选')}
                allowClear
              />
            </div>
            <div className="field">
              <span className="field-label">{t('间接领导（N+2）')}</span>
              <UserPicker
                value={indirectLeader}
                onChange={setIndirectLeader}
                placeholder={t('输入姓名/账号搜索间接领导')}
                ariaLabel={t('按间接领导筛选')}
                allowClear
              />
            </div>
            <label className="field">
              <span className="field-label">{t('所属项目（有该项目任务）')}</span>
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

      {usersQuery.isLoading ? (
        <LoadingPane label={t('正在加载成员列表…')} />
      ) : usersQuery.isError ? (
        <ErrorPane message={getErrorMessage(usersQuery.error)} onRetry={() => void usersQuery.refetch()} />
      ) : users.length === 0 ? (
        <div className="panel">
          <EmptyState
            title={hasFilters ? t('没有符合条件的成员') : t('还没有成员')}
            description={hasFilters ? t('换一个关键词或筛选条件试试。') : t('新增第一位成员，并为其设置部门、科室与初始密码。')}
            action={
              hasFilters ? (
                <Button variant="secondary" onClick={clearFilters}>
                  {t('清空筛选')}
                </Button>
              ) : (
                <Button
                  variant="primary"
                  icon={<Plus size={16} />}
                  onClick={() => setFormState({ open: true, target: null })}
                >
                  {t('新增成员')}
                </Button>
              )
            }
          />
        </div>
      ) : (
        <>
          <div className="batch-toolbar" role="toolbar" aria-label={t('成员批量操作')}>
            <div className="batch-toolbar-left">
              <Button
                variant="secondary"
                size="sm"
                icon={<UsersRound size={14} />}
                loading={idsLoading}
                onClick={() => void selectAllFiltered()}
              >
                {t('全选筛选结果（{count}）', { count: total })}
              </Button>
              <Button variant="secondary" size="sm" loading={idsLoading} onClick={() => void invertSelection()}>
                {t('反选')}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setSelectedIds([])} disabled={selectedIds.length === 0}>
                {t('清空选择')}
              </Button>
              <span className="batch-selected-count">
                {allFilteredSelected
                  ? t('已选中筛选结果全部 {count} 人', { count: selectedIds.length })
                  : t('已选 {count} 人', { count: selectedIds.length })}
              </span>
            </div>
            <Button
              variant="primary"
              size="sm"
              icon={<Edit3 size={14} />}
              disabled={selectedIds.length === 0}
              onClick={() => setBatchOpen(true)}
            >
              {t('批量修改（{count}）', { count: selectedIds.length })}
            </Button>
          </div>
          <div className={`table-shell ${usersQuery.isFetching ? 'is-refreshing' : ''}`}>
            <div className="table-scroll">
              <table className="data-table team-table">
                <thead>
                  <tr>
                    <th className="checkbox-cell">
                      <input
                        type="checkbox"
                        checked={allPageSelected}
                        onChange={togglePage}
                        aria-label={t('全选本页成员')}
                        title={t('全选本页')}
                      />
                    </th>
                    <th>{t('成员')}</th>
                    <th>{t('部门')}</th>
                    <th>{t('科室')}</th>
                    <th>{t('角色')}</th>
                    <th>{t('直接领导 N+1')}</th>
                    <th>{t('间接领导 N+2')}</th>
                    <th>{t('状态')}</th>
                    <th className="th-actions">{t('操作')}</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((item) => (
                    <tr key={item.id} className={`${item.active ? '' : 'row-inactive'} ${selectedSet.has(item.id) ? 'row-selected' : ''}`}>
                      <td className="checkbox-cell">
                        <input
                          type="checkbox"
                          checked={selectedSet.has(item.id)}
                          onChange={() => toggleRow(item.id)}
                          aria-label={t('选择成员 {name}', { name: item.name })}
                        />
                      </td>
                      <td>
                        <span className="cell-person">
                          <Avatar name={item.name} id={item.id} size="md" />
                          <span className="team-person-text">
                            <span className="team-person-name">{item.name}</span>
                            <span className="team-person-username">@{item.username}</span>
                          </span>
                        </span>
                      </td>
                      <td>{item.departmentName}</td>
                      <td className="cell-muted">{item.sectionName ?? '—'}</td>
                      <td>
                        <span className={rolePillClass(roleOptions, item.role)}>{roleNameOf(roleOptions, item.role)}</span>
                      </td>
                      <td className="cell-leader">{item.directLeaderName ?? '—'}</td>
                      <td className="cell-leader">{item.indirectLeaderName ?? '—'}</td>
                      <td>
                        {item.active ? (
                          <span className="account-state is-active">
                            <span className="state-dot" aria-hidden="true" />
                            {t('启用中')}
                          </span>
                        ) : (
                          <span className="account-state is-inactive">
                            <span className="state-dot" aria-hidden="true" />
                            {t('已停用')}
                          </span>
                        )}
                      </td>
                      <td className="cell-actions">
                        <div className="row-actions">
                          <button
                            type="button"
                            className="row-action"
                            title={t('编辑成员')}
                            aria-label={t('编辑成员 {name}', { name: item.name })}
                            onClick={() => setFormState({ open: true, target: item })}
                          >
                            <Edit3 size={15} />
                          </button>
                          <button
                            type="button"
                            className="row-action"
                            title={t('修改 / 复位密码')}
                            aria-label={t('修改或复位 {name} 的密码', { name: item.name })}
                            onClick={() => setPasswordTarget(item)}
                          >
                            <KeyRound size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="table-foot team-foot">
              <span className="team-foot-note">
                <ShieldCheck size={14} aria-hidden="true" />
                {t('可勾选本页、全选筛选结果后反选，并批量修改部门 / 科室、角色、状态、直接领导与间接领导；停用账号、修改或复位密码后旧令牌立即失效；系统始终至少保留一名启用中的管理员。')}
              </span>
            </div>
          </div>
          <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPageChange={setPage} />
        </>
      )}

      <UserFormModal
        open={formState.open}
        target={formState.target}
        departments={departments}
        onClose={() => setFormState({ open: false, target: null })}
      />

      <PasswordResetModal
        open={passwordTarget !== null}
        target={passwordTarget}
        onClose={() => setPasswordTarget(null)}
      />

      <BatchUserEditModal
        open={batchOpen}
        count={selectedIds.length}
        selectedIds={selectedIds}
        departments={departments}
        onClose={() => setBatchOpen(false)}
        onSaved={() => {
          setBatchOpen(false);
          setSelectedIds([]);
          setAllFilteredIds(null);
          invalidateUsers(queryClient);
          queryClient.invalidateQueries({ queryKey: ['board'] });
          queryClient.invalidateQueries({ queryKey: ['tasks'] });
          queryClient.invalidateQueries({ queryKey: ['work-logs'] });
          queryClient.invalidateQueries({ queryKey: ['meetings'] });
          queryClient.invalidateQueries({ queryKey: ['load'] });
        }}
      />
    </div>
  );
}

function BatchUserEditModal({
  open,
  count,
  selectedIds,
  departments,
  onClose,
  onSaved,
}: {
  open: boolean;
  count: number;
  selectedIds: number[];
  departments: { id: number; name: string }[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const rolesQuery = useRoles();
  const allRoles = rolesQuery.data ?? [];
  const roleOptions = activeRoles(allRoles);
  const rolesRef = useRef(allRoles);
  rolesRef.current = allRoles;
  const [useDept, setUseDept] = useState(false);
  const [departmentId, setDepartmentId] = useState(0);
  const [sectionId, setSectionId] = useState(0);
  const [useRole, setUseRole] = useState(false);
  const [role, setRole] = useState<Role>('member');
  const [useActive, setUseActive] = useState(false);
  const [active, setActive] = useState(true);
  const [useDirect, setUseDirect] = useState(false);
  const [directLeader, setDirectLeader] = useState<UserOption | null>(null);
  const [clearDirect, setClearDirect] = useState(false);
  const [useIndirect, setUseIndirect] = useState(false);
  const [indirectLeader, setIndirectLeader] = useState<UserOption | null>(null);
  const [clearIndirect, setClearIndirect] = useState(false);
  const [formError, setFormError] = useState('');

  const sectionsQuery = useQuery({
    queryKey: ['departments', departmentId, 'sections'],
    queryFn: () => departmentsApi.sections(departmentId || undefined),
    enabled: open && departmentId > 0,
    staleTime: 60_000,
  });
  const sections = sectionsQuery.data ?? [];

  useEffect(() => {
    if (!open) return;
    setUseDept(false);
    setDepartmentId(0);
    setSectionId(0);
    setUseRole(false);
    setRole(
      rolesRef.current.find((item) => item.code === 'member' && item.active)?.code ??
        rolesRef.current.find((item) => item.active)?.code ??
        'member',
    );
    setUseActive(false);
    setActive(true);
    setUseDirect(false);
    setDirectLeader(null);
    setClearDirect(false);
    setUseIndirect(false);
    setIndirectLeader(null);
    setClearIndirect(false);
    setFormError('');
  }, [open]);

  const mutation = useMutation({
    mutationFn: (changes: UserBatchChanges) =>
      usersApi.batchUpdate({ ids: selectedIds, selectAll: false, changes }),
    onSuccess: (result) => {
      toast.success(t('已批量修改 {count} 名成员的配置', { count: result.affected }));
      onSaved();
    },
    onError: (error) => setFormError(getErrorMessage(error)),
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    if (!useDept && !useRole && !useActive && !useDirect && !useIndirect) {
      setFormError(t('请至少勾选一项要批量修改的属性。'));
      return;
    }
    if (useDept) {
      if (!departmentId) {
        setFormError(t('请选择批量修改后的部门。'));
        return;
      }
      if (!sectionId) {
        setFormError(t('请选择批量修改后的科室。'));
        return;
      }
    }
    if (useDirect && !clearDirect && !directLeader) {
      setFormError(t('请选择直接领导，或勾选清空直接领导。'));
      return;
    }
    if (useIndirect && !clearIndirect && !indirectLeader) {
      setFormError(t('请选择间接领导，或勾选清空间接领导。'));
      return;
    }
    const changes: UserBatchChanges = {
      setDepartment: useDept,
      departmentId: useDept ? departmentId : null,
      sectionId: useDept ? sectionId : null,
      setRole: useRole,
      role: useRole ? role : null,
      setActive: useActive,
      active: useActive ? active : null,
      setDirectLeader: useDirect,
      directLeaderId: useDirect && !clearDirect ? directLeader?.id ?? null : null,
      clearDirectLeader: useDirect && clearDirect,
      setIndirectLeader: useIndirect,
      indirectLeaderId: useIndirect && !clearIndirect ? indirectLeader?.id ?? null : null,
      clearIndirectLeader: useIndirect && clearIndirect,
    };
    mutation.mutate(changes);
  };

  const formId = 'batch-user-edit-form';
  return (
    <Modal
      open={open}
      onClose={() => {
        if (!mutation.isPending) onClose();
      }}
      title={t('批量修改成员配置')}
      description={t('将对已选中的 {count} 名成员生效；仅勾选的属性会被修改，其余属性保持不变。', { count })}
      size="md"
      busy={mutation.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            {t('取消')}
          </Button>
          <Button variant="primary" type="submit" form={formId} loading={mutation.isPending}>
            {t('批量保存（{count} 人）', { count })}
          </Button>
        </>
      }
    >
      <form id={formId} className="form-grid batch-edit-form" onSubmit={handleSubmit} noValidate>
        {formError && (
          <div className="form-error span-2" role="alert">
            {formError}
          </div>
        )}
        <div className="field span-2 batch-field-card">
          <label className="checkbox-row">
            <input type="checkbox" checked={useDept} onChange={(event) => setUseDept(event.target.checked)} />
            <span>
              <span className="checkbox-title">{t('调整部门与科室')}</span>
              <span className="checkbox-hint">{t('成员调部门或科室后，其历史任务、工时与看板归属会同步更新。')}</span>
            </span>
          </label>
          {useDept && (
            <div className="form-grid batch-inline-grid">
              <Field label={t('所属部门')} required>
                <select
                  className="select"
                  value={departmentId}
                  onChange={(event) => {
                    setDepartmentId(Number(event.target.value));
                    setSectionId(0);
                  }}
                >
                  <option value={0} disabled>{t('请选择部门')}</option>
                  {departments.map((dept) => (
                    <option key={dept.id} value={dept.id}>{dept.name}</option>
                  ))}
                </select>
              </Field>
              <Field label={t('所属科室')} required>
                <select
                  className="select"
                  value={sectionId}
                  disabled={!departmentId || sectionsQuery.isLoading}
                  onChange={(event) => setSectionId(Number(event.target.value))}
                >
                  <option value={0} disabled>{t('请选择科室')}</option>
                  {sections.map((section) => (
                    <option key={section.id} value={section.id}>{section.name}</option>
                  ))}
                </select>
              </Field>
            </div>
          )}
        </div>

        <div className="field batch-field-card">
          <label className="checkbox-row">
            <input type="checkbox" checked={useRole} onChange={(event) => setUseRole(event.target.checked)} />
            <span><span className="checkbox-title">{t('修改角色')}</span></span>
          </label>
          {useRole && (
            <select className="select" value={role} onChange={(event) => setRole(event.target.value as Role)}>
              {roleOptions.map((item) => (
                <option key={item.code} value={item.code}>
                  {roleLabel(item.code, item.name)}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="field batch-field-card">
          <label className="checkbox-row">
            <input type="checkbox" checked={useActive} onChange={(event) => setUseActive(event.target.checked)} />
            <span><span className="checkbox-title">{t('修改账号状态')}</span></span>
          </label>
          {useActive && (
            <select className="select" value={active ? 'true' : 'false'} onChange={(event) => setActive(event.target.value === 'true')}>
              <option value="true">{t('启用中')}</option>
              <option value="false">{t('已停用')}</option>
            </select>
          )}
        </div>

        <div className="field span-2 batch-field-card">
          <label className="checkbox-row">
            <input type="checkbox" checked={useDirect} onChange={(event) => setUseDirect(event.target.checked)} />
            <span>
              <span className="checkbox-title">{t('修改直接领导（N+1）')}</span>
              <span className="checkbox-hint">{t('直接领导的敏捷看板可查看其下属的会议纪要与待办进展。')}</span>
            </span>
          </label>
          {useDirect && (
            <div className="batch-leader-row">
              <label className="checkbox-inline">
                <input type="checkbox" checked={clearDirect} onChange={(event) => setClearDirect(event.target.checked)} />
                <span>{t('清空直接领导')}</span>
              </label>
              {!clearDirect && (
                <UserPicker
                  value={directLeader}
                  onChange={setDirectLeader}
                  placeholder={t('输入姓名/账号搜索直接领导')}
                  ariaLabel={t('批量设置直接领导')}
                  allowClear
                />
              )}
            </div>
          )}
        </div>

        <div className="field span-2 batch-field-card">
          <label className="checkbox-row">
            <input type="checkbox" checked={useIndirect} onChange={(event) => setUseIndirect(event.target.checked)} />
            <span>
              <span className="checkbox-title">{t('修改间接领导（N+2）')}</span>
              <span className="checkbox-hint">{t('间接领导的敏捷看板同样可查看其下属的会议纪要与待办进展。')}</span>
            </span>
          </label>
          {useIndirect && (
            <div className="batch-leader-row">
              <label className="checkbox-inline">
                <input type="checkbox" checked={clearIndirect} onChange={(event) => setClearIndirect(event.target.checked)} />
                <span>{t('清空间接领导')}</span>
              </label>
              {!clearIndirect && (
                <UserPicker
                  value={indirectLeader}
                  onChange={setIndirectLeader}
                  placeholder={t('输入姓名/账号搜索间接领导')}
                  ariaLabel={t('批量设置间接领导')}
                  allowClear
                />
              )}
            </div>
          )}
        </div>
      </form>
    </Modal>
  );
}
