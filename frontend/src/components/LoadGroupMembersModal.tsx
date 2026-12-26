import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, UserPlus, X } from 'lucide-react';
import { getErrorMessage } from '../api/client';
import { departmentsApi, loadApi, projectsApi, usersApi } from '../api/endpoints';
import type { LoadGroupDetail, UserOption } from '../api/types';
import { formatProjectLabel } from '../lib/project';
import { roleByCode, roleNameOf, useRoles } from '../lib/roles';
import { roleLabel } from '../lib/taskFlow';
import { useDebouncedValue } from '../lib/hooks';
import { useI18n } from '../preferences/PreferencesContext';
import { Modal } from './Modal';
import { useToast } from './Toast';
import { Avatar, Button, ErrorPane, LoadingPane } from './ui';

interface LoadGroupMembersModalProps {
  open: boolean;
  groupId: number | null;
  onClose: () => void;
}

export function LoadGroupMembersModal({ open, groupId, onClose }: LoadGroupMembersModalProps) {
  const { t } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const rolesQuery = useRoles();
  const roleOptions = rolesQuery.data ?? [];
  const isMemberRole = (code: string | null | undefined) =>
    !code || (roleByCode(roleOptions, code)?.level ?? code) === 'member';

  const [keyword, setKeyword] = useState('');
  const keywordDebounced = useDebouncedValue(keyword.trim(), 300);
  const [departmentId, setDepartmentId] = useState<number | ''>('');
  const [sectionId, setSectionId] = useState<number | ''>('');
  const [projectId, setProjectId] = useState<number | ''>('');
  const [role, setRole] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (!open) return;
    setKeyword('');
    setDepartmentId('');
    setSectionId('');
    setProjectId('');
    setRole('');
    setSelectedIds(new Set());
  }, [open, groupId]);

  const detailQuery = useQuery({
    queryKey: ['load', 'group', groupId],
    queryFn: () => loadApi.group(groupId as number),
    enabled: open && groupId !== null,
  });
  const detail = detailQuery.data;

  const departmentsQuery = useQuery({
    queryKey: ['departments'],
    queryFn: () => departmentsApi.list(),
    enabled: open,
    staleTime: 300_000,
  });
  const sectionsQuery = useQuery({
    queryKey: ['sections', departmentId || 'all'],
    queryFn: () => departmentsApi.sections(departmentId || undefined),
    enabled: open,
    staleTime: 120_000,
  });
  const projectsQuery = useQuery({
    queryKey: ['projects', 'active'],
    queryFn: () => projectsApi.list(false),
    enabled: open,
    staleTime: 120_000,
  });

  const searchQuery = useQuery({
    queryKey: ['load', 'member-search', { keyword: keywordDebounced, departmentId, sectionId, projectId, role }],
    queryFn: () =>
      usersApi.search({
        keyword: keywordDebounced,
        departmentId,
        sectionId,
        projectId,
        role,
        status: 'active',
        page: 1,
        pageSize: 100,
      }),
    enabled: open,
    placeholderData: (previous) => previous,
  });

  const memberIds = useMemo(
    () => new Set((detail?.members ?? []).map((member) => member.userId)),
    [detail],
  );
  const candidates = useMemo<UserOption[]>(
    () =>
      (searchQuery.data?.items ?? []).map((user) => ({
        id: user.id,
        username: user.username,
        name: user.name,
        departmentId: user.departmentId,
        departmentName: user.departmentName,
        sectionId: user.sectionId,
        sectionName: user.sectionName,
        role: user.role,
        active: user.active,
      })),
    [searchQuery.data],
  );
  const selectableIds = useMemo(
    () => candidates.filter((candidate) => !memberIds.has(candidate.id)).map((candidate) => candidate.id),
    [candidates, memberIds],
  );
  const allSelected = selectableIds.length > 0 && selectableIds.every((id) => selectedIds.has(id));

  const invalidateLoad = () => {
    if (groupId === null) return;
    queryClient.invalidateQueries({ queryKey: ['load', 'group', groupId] });
    queryClient.invalidateQueries({ queryKey: ['load', 'groups'] });
    queryClient.invalidateQueries({ queryKey: ['load', 'overview'] });
  };

  const addMutation = useMutation({
    mutationFn: (userIds: number[]) => loadApi.addMembers(groupId as number, userIds),
    onSuccess: (updated: LoadGroupDetail, userIds) => {
      queryClient.setQueryData(['load', 'group', groupId], updated);
      invalidateLoad();
      setSelectedIds(new Set());
      toast.success(t('已批量添加 {count} 名成员到分组', { count: userIds.length }));
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
      invalidateLoad();
    },
  });

  const removeMutation = useMutation({
    mutationFn: (userId: number) => loadApi.removeMember(groupId as number, userId),
    onSuccess: (updated: LoadGroupDetail) => {
      queryClient.setQueryData(['load', 'group', groupId], updated);
      invalidateLoad();
      toast.success(t('成员已从分组移除'));
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
      invalidateLoad();
    },
  });

  const toggleCandidate = (userId: number) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  };

  const toggleAll = () => {
    setSelectedIds(() => {
      if (allSelected) return new Set<number>();
      return new Set(selectableIds);
    });
  };

  const selectedList = Array.from(selectedIds);
  const busy = addMutation.isPending || removeMutation.isPending;
  const canEdit = detail?.canEdit ?? false;

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      title={t('管理分组成员')}
      description={detail ? t('分组：{name}（{count} 人）· 通过部门 / 科室 / 项目 / 角色筛选成员后批量添加到当前分组', { name: detail.name, count: detail.members.length }) : undefined}
      size="xl"
      busy={busy}
      footer={
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          {t('关闭')}
        </Button>
      }
    >
      {detailQuery.isLoading ? (
        <LoadingPane label={t('正在加载分组…')} />
      ) : detailQuery.isError ? (
        <ErrorPane message={getErrorMessage(detailQuery.error)} onRetry={() => void detailQuery.refetch()} />
      ) : detail ? (
        <div className="load-members-layout">
          <section className="load-members-current" aria-label={t('当前分组成员')}>
            <div className="load-members-head">
              <h3 className="load-subtitle">{t('当前分组成员')}</h3>
              <span className="panel-badge">{t('{count} 人', { count: detail.members.length })}</span>
            </div>
            {detail.members.length === 0 ? (
              <p className="load-muted">{t('分组还没有成员，请在右侧筛选后批量添加。')}</p>
            ) : (
              <ul className="load-current-list">
                {detail.members.map((member) => (
                  <li key={member.userId} className="load-current-item">
                    <Avatar name={member.name} id={member.userId} size="sm" />
                    <span className="load-current-main">
                      <span className="load-current-name">
                        {member.name}
                        <span className="load-current-username">@{member.username}</span>
                      </span>
                      <span className="load-current-meta">
                        {member.departmentName}
                        {member.sectionName ? ` · ${member.sectionName}` : ''} · {roleNameOf(roleOptions, member.role)}
                        {member.active ? '' : ` · ${t('已停用')}`}
                      </span>
                    </span>
                    {canEdit && (
                      <button
                        type="button"
                        className="row-action row-action-danger"
                        title={t('移出分组')}
                        aria-label={t('将 {name} 移出分组', { name: member.name })}
                        disabled={busy}
                        onClick={() => removeMutation.mutate(member.userId)}
                      >
                        <X size={15} />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="load-members-picker" aria-label={t('筛选并批量添加成员')}>
            <div className="load-members-head">
              <h3 className="load-subtitle">{t('筛选并批量添加成员')}</h3>
              {!canEdit && <span className="load-readonly-note">{t('只有分组创建者或管理员可以调整成员')}</span>}
            </div>
            <div className="load-member-filters">
              <label className="filter-search load-member-search">
                <Search size={14} aria-hidden="true" />
                <input
                  value={keyword}
                  onChange={(event) => setKeyword(event.target.value)}
                  placeholder={t('搜索姓名、账号、部门、科室')}
                  aria-label={t('搜索待添加成员')}
                />
              </label>
              <select
                className="select filter-select"
                value={departmentId}
                onChange={(event) => {
                  setDepartmentId(event.target.value ? Number(event.target.value) : '');
                  setSectionId('');
                }}
                aria-label={t('按部门筛选')}
              >
                <option value="">{t('全部部门')}</option>
                {(departmentsQuery.data ?? []).map((dept) => (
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
                {(projectsQuery.data ?? []).map((project) => (
                  <option key={project.id} value={project.id}>{formatProjectLabel(project)}</option>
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
            </div>

            <div className="load-picker-actions">
              <label className="load-check-all">
                <input
                  type="checkbox"
                  checked={allSelected}
                  disabled={!canEdit || selectableIds.length === 0}
                  onChange={toggleAll}
                />
                <span>{t('全选当前筛选结果')}</span>
              </label>
              <span className="load-picker-count">
                {searchQuery.data
                  ? t('筛选到 {total} 名启用成员（已选 {selected} 人）', {
                      total: searchQuery.data.total,
                      selected: selectedList.length,
                    })
                  : ''}
              </span>
              <Button
                variant="primary"
                size="sm"
                icon={<UserPlus size={14} />}
                disabled={!canEdit || selectedList.length === 0 || busy}
                loading={addMutation.isPending}
                onClick={() => addMutation.mutate(selectedList)}
              >
                {t('批量添加到分组')}
                {selectedList.length > 0 ? `（${selectedList.length}）` : ''}
              </Button>
            </div>

            {searchQuery.isError ? (
              <ErrorPane message={getErrorMessage(searchQuery.error)} onRetry={() => void searchQuery.refetch()} />
            ) : searchQuery.isLoading ? (
              <LoadingPane label={t('正在搜索成员…')} />
            ) : candidates.length === 0 ? (
              <p className="load-muted load-picker-empty">{t('没有符合筛选条件的启用成员。')}</p>
            ) : (
              <ul className="load-candidate-list">
                {candidates.map((candidate) => {
                  const isMember = memberIds.has(candidate.id);
                  const isSelected = selectedIds.has(candidate.id);
                  return (
                    <li key={candidate.id}>
                      <label className={`load-candidate ${isMember ? 'is-member' : ''} ${isSelected ? 'is-selected' : ''}`}>
                        <input
                          type="checkbox"
                          checked={isMember || isSelected}
                          disabled={isMember || !canEdit}
                          onChange={() => toggleCandidate(candidate.id)}
                        />
                        <Avatar name={candidate.name} id={candidate.id} size="sm" />
                        <span className="load-candidate-main">
                          <span className="load-candidate-name">
                            {candidate.name}
                            <span className="load-candidate-username">@{candidate.username}</span>
                          </span>
                          <span className="load-candidate-meta">
                            {candidate.departmentName}
                            {candidate.sectionName ? ` · ${candidate.sectionName}` : ''}
                            {!isMemberRole(candidate.role) ? ` · ${roleNameOf(roleOptions, candidate.role)}` : ''}
                          </span>
                        </span>
                        {isMember && <span className="load-member-tag">{t('已在分组')}</span>}
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
            {searchQuery.data && searchQuery.data.total > candidates.length && (
              <p className="load-muted load-picker-empty">
                {t('仅显示前 {shown} 名（共 {total} 名），请通过上方筛选缩小范围', {
                  shown: candidates.length,
                  total: searchQuery.data.total,
                })}
              </p>
            )}
          </section>
        </div>
      ) : null}
    </Modal>
  );
}
