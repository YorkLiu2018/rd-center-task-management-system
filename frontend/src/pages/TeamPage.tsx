import { useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Edit3, KeyRound, Plus, Search, ShieldCheck, X } from 'lucide-react';
import { getErrorMessage } from '../api/client';
import { departmentsApi, usersApi } from '../api/endpoints';
import type { Role, User } from '../api/types';
import { PasswordResetModal } from '../components/PasswordResetModal';
import { UserFormModal } from '../components/UserFormModal';
import { Avatar, Button, EmptyState, ErrorPane, LoadingPane, PageHeader, Pagination } from '../components/ui';
import { useDebouncedValue } from '../lib/hooks';
import { roleLabel } from '../lib/taskFlow';
import { useI18n } from '../preferences/PreferencesContext';

const PAGE_SIZE = 12;

export function TeamPage() {
  const { t } = useI18n();
  const [keyword, setKeyword] = useState('');
  const keywordDebounced = useDebouncedValue(keyword.trim(), 300);
  const [departmentId, setDepartmentId] = useState<number | ''>('');
  const [sectionId, setSectionId] = useState<number | ''>('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState<'active' | 'inactive' | 'all'>('all');
  const [page, setPage] = useState(1);
  const [formState, setFormState] = useState<{ open: boolean; target: User | null }>({ open: false, target: null });
  const [passwordTarget, setPasswordTarget] = useState<User | null>(null);

  const filters = useMemo(
    () => ({ keyword: keywordDebounced, departmentId, sectionId, role, status }),
    [keywordDebounced, departmentId, sectionId, role, status],
  );

  useEffect(() => {
    setPage(1);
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

  const usersQuery = useQuery({
    queryKey: ['users', 'search', { page, ...filters }],
    queryFn: () =>
      usersApi.search({
        keyword: keywordDebounced,
        departmentId,
        sectionId,
        role,
        status,
        page,
        pageSize: PAGE_SIZE,
      }),
    placeholderData: keepPreviousData,
  });

  const users = usersQuery.data?.items ?? [];
  const hasFilters = Boolean(keyword || departmentId !== '' || sectionId !== '' || role || status !== 'all');

  const clearFilters = () => {
    setKeyword('');
    setDepartmentId('');
    setSectionId('');
    setRole('');
    setStatus('all');
  };

  const handleDepartmentChange = (value: string) => {
    setDepartmentId(value ? Number(value) : '');
    setSectionId('');
  };

  return (
    <div className="page team-page">
      <PageHeader
        title={t('成员管理')}
        description={t('维护研发中心成员、部门、科室与角色，并可为任意成员修改或复位密码。管理员拥有全部权限，部门经理可管理本部门任务，成员管理自己的任务与工时。')}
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
        {(['admin', 'manager', 'member'] as Role[]).map((item) => (
          <div key={item} className="role-strip-item">
            <span className={`role-pill role-${item}`}>{roleLabel(item)}</span>
            <span className="role-strip-desc">
              {item === 'admin'
                ? t('全部部门任务、成员账号、密码修改/复位、系统配置与看板全量刷新')
                : item === 'manager'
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
          <option value="admin">{roleLabel('admin')}</option>
          <option value="manager">{roleLabel('manager')}</option>
          <option value="member">{roleLabel('member')}</option>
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
        {hasFilters && (
          <Button variant="ghost" size="sm" icon={<X size={14} />} onClick={clearFilters}>
            {t('清空筛选')}
          </Button>
        )}
        <span className="filter-count">
          {usersQuery.data ? t('共 {count} 人', { count: usersQuery.data.total }) : ''}
        </span>
      </div>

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
          <div className={`table-shell ${usersQuery.isFetching ? 'is-refreshing' : ''}`}>
            <div className="table-scroll">
              <table className="data-table team-table">
                <thead>
                  <tr>
                    <th>{t('成员')}</th>
                    <th>{t('部门')}</th>
                    <th>{t('科室')}</th>
                    <th>{t('角色')}</th>
                    <th>{t('状态')}</th>
                    <th className="th-actions">{t('操作')}</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((item) => (
                    <tr key={item.id} className={item.active ? '' : 'row-inactive'}>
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
                        <span className={`role-pill role-${item.role}`}>{roleLabel(item.role)}</span>
                      </td>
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
                {t('停用账号、修改或复位密码后旧令牌立即失效；系统始终至少保留一名启用中的管理员。')}
              </span>
            </div>
          </div>
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={usersQuery.data?.total ?? 0}
            onPageChange={setPage}
          />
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
    </div>
  );
}
