import { useEffect, useMemo, useState, type Dispatch, type FormEvent, type ReactNode, type SetStateAction } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Briefcase,
  Building2,
  Check,
  Edit3,
  Info,
  Layers,
  Lightbulb,
  Mail,
  MessageSquare,
  Plus,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  UserCog,
  UsersRound,
  X,
} from 'lucide-react';
import { getErrorMessage } from '../api/client';
import { configApi } from '../api/endpoints';
import type {
  BatchConfigChanges,
  DepartmentAdmin,
  MeetingTypeAdmin,
  ProjectAdmin,
  RoleAdmin,
  RoleLevel,
  SaveRolePayload,
  SectionAdmin,
} from '../api/types';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { LessonsConfigPanel } from '../components/LessonsConfigPanel';
import { Modal } from '../components/Modal';
import { useToast } from '../components/Toast';
import { Button, EmptyState, ErrorPane, Field, LoadingPane, PageHeader } from '../components/ui';
import { ROLE_LEVEL_OPTIONS, roleLevelLabel, rolePillClass } from '../lib/roles';
import { roleLabel } from '../lib/taskFlow';
import { useI18n } from '../preferences/PreferencesContext';

type ConfigTab = 'departments' | 'sections' | 'projects' | 'meetingTypes' | 'lessons' | 'roleConfigs' | 'contact' | 'roles';

interface DepartmentFormState {
  open: boolean;
  target: DepartmentAdmin | null;
}
interface SectionFormState {
  open: boolean;
  target: SectionAdmin | null;
}
interface ProjectFormState {
  open: boolean;
  target: ProjectAdmin | null;
}
interface MeetingTypeFormState {
  open: boolean;
  target: MeetingTypeAdmin | null;
}
interface RoleFormState {
  open: boolean;
  target: RoleAdmin | null;
}

export function SystemConfigPage() {
  const { t } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<ConfigTab>('departments');
  const [sectionDeptFilter, setSectionDeptFilter] = useState<number | ''>('');
  const [departmentForm, setDepartmentForm] = useState<DepartmentFormState>({ open: false, target: null });
  const [sectionForm, setSectionForm] = useState<SectionFormState>({ open: false, target: null });
  const [projectForm, setProjectForm] = useState<ProjectFormState>({ open: false, target: null });
  const [meetingTypeForm, setMeetingTypeForm] = useState<MeetingTypeFormState>({ open: false, target: null });
  const [deleteMeetingType, setDeleteMeetingType] = useState<MeetingTypeAdmin | null>(null);
  const [deleteMeetingTypeError, setDeleteMeetingTypeError] = useState('');
  const [roleForm, setRoleForm] = useState<RoleFormState>({ open: false, target: null });
  const [deleteRole, setDeleteRole] = useState<RoleAdmin | null>(null);
  const [deleteRoleError, setDeleteRoleError] = useState('');

  const [deptSearch, setDeptSearch] = useState('');
  const [sectionSearch, setSectionSearch] = useState('');
  const [projectSearch, setProjectSearch] = useState('');
  const [meetingTypeSearch, setMeetingTypeSearch] = useState('');
  const [roleSearch, setRoleSearch] = useState('');
  const [selectedDepts, setSelectedDepts] = useState<number[]>([]);
  const [selectedSections, setSelectedSections] = useState<number[]>([]);
  const [selectedProjects, setSelectedProjects] = useState<number[]>([]);
  const [selectedMeetingTypes, setSelectedMeetingTypes] = useState<number[]>([]);
  const [selectedRoles, setSelectedRoles] = useState<number[]>([]);
  const [deptSort, setDeptSort] = useState('');
  const [sectionSort, setSectionSort] = useState('');
  const [projectSort, setProjectSort] = useState('');
  const [meetingTypeSort, setMeetingTypeSort] = useState('');
  const [roleSort, setRoleSort] = useState('');

  const departmentsQuery = useQuery({
    queryKey: ['config', 'departments'],
    queryFn: () => configApi.departments(),
  });
  const sectionsQuery = useQuery({
    queryKey: ['config', 'sections', sectionDeptFilter || 'all'],
    queryFn: () => configApi.sections(sectionDeptFilter || undefined),
  });
  const projectsQuery = useQuery({
    queryKey: ['config', 'projects'],
    queryFn: () => configApi.projects(),
  });
  const meetingTypesQuery = useQuery({
    queryKey: ['config', 'meeting-types'],
    queryFn: () => configApi.meetingTypes(),
  });
  const settingsQuery = useQuery({
    queryKey: ['config', 'settings'],
    queryFn: () => configApi.settings(),
  });
  const rolesConfigQuery = useQuery({
    queryKey: ['config', 'roles'],
    queryFn: () => configApi.roles(),
  });

  const departments = departmentsQuery.data ?? [];
  const sections = sectionsQuery.data ?? [];
  const projects = projectsQuery.data ?? [];
  const meetingTypes = meetingTypesQuery.data ?? [];
  const rolesConfig = rolesConfigQuery.data ?? [];

  const filteredDepartments = useMemo(() => {
    const term = deptSearch.trim().toLowerCase();
    return term ? departments.filter((d) => d.name.toLowerCase().includes(term)) : departments;
  }, [departments, deptSearch]);
  const filteredSections = useMemo(() => {
    const term = sectionSearch.trim().toLowerCase();
    return term
      ? sections.filter((s) => s.name.toLowerCase().includes(term) || s.departmentName.toLowerCase().includes(term))
      : sections;
  }, [sections, sectionSearch]);
  const filteredProjects = useMemo(() => {
    const term = projectSearch.trim().toLowerCase();
    return term
      ? projects.filter(
          (p) =>
            p.customerName.toLowerCase().includes(term) ||
            p.projectCode.toLowerCase().includes(term) ||
            p.projectNumber.toLowerCase().includes(term),
        )
      : projects;
  }, [projects, projectSearch]);

  const filteredMeetingTypes = useMemo(() => {
    const term = meetingTypeSearch.trim().toLowerCase();
    return term
      ? meetingTypes.filter((type) => type.name.toLowerCase().includes(term))
      : meetingTypes;
  }, [meetingTypes, meetingTypeSearch]);

  const filteredRoles = useMemo(() => {
    const term = roleSearch.trim().toLowerCase();
    if (!term) return rolesConfig;
    return rolesConfig.filter(
      (role) =>
        role.name.toLowerCase().includes(term) ||
        role.code.toLowerCase().includes(term) ||
        roleLevelLabel(role.level).toLowerCase().includes(term),
    );
  }, [rolesConfig, roleSearch]);

  useEffect(() => {
    setSelectedDepts([]);
  }, [deptSearch]);
  useEffect(() => {
    setSelectedSections([]);
  }, [sectionSearch, sectionDeptFilter]);
  useEffect(() => {
    setSelectedProjects([]);
  }, [projectSearch]);
  useEffect(() => {
    setSelectedMeetingTypes([]);
  }, [meetingTypeSearch]);
  useEffect(() => {
    setSelectedRoles([]);
  }, [roleSearch]);

  type BatchKind = 'dept' | 'section' | 'project' | 'meetingType' | 'role';
  const batchMutation = useMutation({
    mutationFn: async (vars: { kind: BatchKind; ids: number[]; changes: BatchConfigChanges }) => {
      if (vars.kind === 'dept') return configApi.batchDepartments(vars.ids, vars.changes);
      if (vars.kind === 'section') return configApi.batchSections(vars.ids, vars.changes);
      if (vars.kind === 'project') return configApi.batchProjects(vars.ids, vars.changes);
      if (vars.kind === 'role') return configApi.batchRoles(vars.ids, vars.changes);
      return configApi.batchMeetingTypes(vars.ids, vars.changes);
    },
    onSuccess: (result, vars) => {
      toast.success(t('已批量修改 {count} 项配置', { count: result.affected }));
      if (vars.kind === 'dept') setSelectedDepts([]);
      if (vars.kind === 'section') setSelectedSections([]);
      if (vars.kind === 'project') setSelectedProjects([]);
      if (vars.kind === 'meetingType') setSelectedMeetingTypes([]);
      if (vars.kind === 'meetingType') refreshMeetingTypes();
      else if (vars.kind === 'role') {
        setSelectedRoles([]);
        refreshRoles();
      } else refreshOrg();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const deleteMeetingTypeMutation = useMutation({
    mutationFn: (id: number) => configApi.deleteMeetingType(id),
    onSuccess: () => {
      toast.success(t('会议类型已删除'));
      setDeleteMeetingType(null);
      setDeleteMeetingTypeError('');
      refreshMeetingTypes();
    },
    onError: (error) => setDeleteMeetingTypeError(getErrorMessage(error)),
  });

  const deleteRoleMutation = useMutation({
    mutationFn: (id: number) => configApi.deleteRole(id),
    onSuccess: () => {
      toast.success(t('角色已删除'));
      setDeleteRole(null);
      setDeleteRoleError('');
      refreshRoles();
    },
    onError: (error) => setDeleteRoleError(getErrorMessage(error)),
  });

  const toggleId = (id: number, setter: Dispatch<SetStateAction<number[]>>) =>
    setter((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  const selectAllIds = (ids: number[], setter: Dispatch<SetStateAction<number[]>>) =>
    setter((current) => (ids.length > 0 && ids.every((id) => current.includes(id)) ? current.filter((id) => !ids.includes(id)) : Array.from(new Set([...current, ...ids]))));
  const invertIds = (ids: number[], current: number[], setter: Dispatch<SetStateAction<number[]>>) =>
    setter(ids.filter((id) => !current.includes(id)));
  const parseSort = (value: string): number | null => {
    const parsed = Number(value);
    if (value.trim() === '' || !Number.isInteger(parsed) || parsed < 0 || parsed > 9999) return null;
    return parsed;
  };
  const runBatch = (kind: BatchKind, ids: number[], changes: BatchConfigChanges) => {
    if (ids.length === 0) return;
    batchMutation.mutate({ kind, ids, changes });
  };
  const runSortBatch = (kind: BatchKind, ids: number[], value: string, onInvalid: () => void) => {
    const parsed = parseSort(value);
    if (parsed === null) {
      onInvalid();
      return;
    }
    runBatch(kind, ids, { setSortOrder: true, sortOrder: parsed });
  };

  const refreshMeetingTypes = () => {
    queryClient.invalidateQueries({ queryKey: ['config', 'meeting-types'] });
    queryClient.invalidateQueries({ queryKey: ['meeting-types'] });
    queryClient.invalidateQueries({ queryKey: ['meetings'] });
    queryClient.invalidateQueries({ queryKey: ['board'] });
  };

  const refreshRoles = () => {
    queryClient.invalidateQueries({ queryKey: ['config', 'roles'] });
    queryClient.invalidateQueries({ queryKey: ['roles'] });
    queryClient.invalidateQueries({ queryKey: ['users'] });
    queryClient.invalidateQueries({ queryKey: ['team'] });
  };

  const refreshOrg = () => {
    queryClient.invalidateQueries({ queryKey: ['config', 'departments'] });
    queryClient.invalidateQueries({ queryKey: ['config', 'sections'] });
    queryClient.invalidateQueries({ queryKey: ['config', 'projects'] });
    queryClient.invalidateQueries({ queryKey: ['departments'] });
    queryClient.invalidateQueries({ queryKey: ['sections'] });
    queryClient.invalidateQueries({ queryKey: ['projects'] });
    queryClient.invalidateQueries({ queryKey: ['tasks'] });
    queryClient.invalidateQueries({ queryKey: ['work-logs'] });
    queryClient.invalidateQueries({ queryKey: ['users'] });
  };

  const tabs: { id: ConfigTab; label: string; icon: ReactNode }[] = [
    { id: 'departments', label: t('部门管理'), icon: <Building2 size={15} aria-hidden="true" /> },
    { id: 'sections', label: t('科室管理'), icon: <Layers size={15} aria-hidden="true" /> },
    { id: 'projects', label: t('项目管理'), icon: <Briefcase size={15} aria-hidden="true" /> },
    { id: 'meetingTypes', label: t('会议类型'), icon: <MessageSquare size={15} aria-hidden="true" /> },
    { id: 'lessons', label: t('经验教训配置'), icon: <Lightbulb size={15} aria-hidden="true" /> },
    { id: 'roleConfigs', label: t('角色管理'), icon: <UserCog size={15} aria-hidden="true" /> },
    { id: 'contact', label: t('联系信息'), icon: <Mail size={15} aria-hidden="true" /> },
    { id: 'roles', label: t('角色与口径说明'), icon: <ShieldCheck size={15} aria-hidden="true" /> },
  ];

  return (
    <div className="page config-page">
      <PageHeader
        title={t('系统配置')}
        description={t('统一维护部门、科室、项目、会议类型、经验教训分类与标签、角色与「联系我们」展示信息；「角色管理」中配置并启用的角色会出现在成员管理的角色下拉选项中，经验教训配置会同步到经验教训板块的下拉选项。')}
      />

      <div className="config-tabs" role="tablist" aria-label={t('系统配置分区')}>
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={`config-tab ${tab === item.id ? 'is-active' : ''}`}
            onClick={() => setTab(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      {tab === 'departments' && (
        <section className="panel config-panel" role="tabpanel" aria-label={t('部门管理')}>
          <header className="panel-head">
            <div>
              <h2 className="panel-title">{t('部门管理')}</h2>
              <p className="panel-sub">{t('部门用于成员归属、任务与工时统计；停用部门前需先调整该部门下的启用成员或科室。')}</p>
            </div>
            <Button
              variant="primary"
              icon={<Plus size={15} />}
              onClick={() => setDepartmentForm({ open: true, target: null })}
            >
              {t('新增部门')}
            </Button>
          </header>
          <ConfigBatchBar
            search={deptSearch}
            onSearch={setDeptSearch}
            placeholder={t('搜索部门名称')}
            selectedCount={selectedDepts.length}
            totalCount={filteredDepartments.length}
            onSelectAll={() => selectAllIds(filteredDepartments.map((d) => d.id), setSelectedDepts)}
            onInvert={() => invertIds(filteredDepartments.map((d) => d.id), selectedDepts, setSelectedDepts)}
            onClear={() => setSelectedDepts([])}
            onEnable={() => runBatch('dept', selectedDepts, { setActive: true, active: true })}
            onDisable={() => runBatch('dept', selectedDepts, { setActive: true, active: false })}
            sortValue={deptSort}
            onSortChange={setDeptSort}
            onSort={() => runSortBatch('dept', selectedDepts, deptSort, () => toast.error(t('排序需为 0-9999 的整数。')))}
            pending={batchMutation.isPending}
          />
          {departmentsQuery.isLoading ? (
            <LoadingPane label={t('正在加载部门…')} />
          ) : departmentsQuery.isError ? (
            <ErrorPane message={getErrorMessage(departmentsQuery.error)} onRetry={() => void departmentsQuery.refetch()} />
          ) : filteredDepartments.length === 0 ? (
            <EmptyState title={t('没有符合条件的部门')} description={t('换一个关键词试试。')} />
          ) : (
            <div className="table-scroll">
              <table className="data-table config-table">
                <thead>
                  <tr>
                    <th className="checkbox-cell">
                      <input
                        type="checkbox"
                        checked={filteredDepartments.length > 0 && filteredDepartments.every((d) => selectedDepts.includes(d.id))}
                        onChange={() => selectAllIds(filteredDepartments.map((d) => d.id), setSelectedDepts)}
                        aria-label={t('全选部门')}
                      />
                    </th>
                    <th>{t('部门名称')}</th>
                    <th className="num">{t('排序')}</th>
                    <th className="num">{t('科室数')}</th>
                    <th className="num">{t('启用成员')}</th>
                    <th>{t('状态')}</th>
                    <th className="th-actions">{t('操作')}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredDepartments.map((dept) => (
                    <tr key={dept.id} className={`${dept.active ? '' : 'row-inactive'} ${selectedDepts.includes(dept.id) ? 'row-selected' : ''}`}>
                      <td className="checkbox-cell">
                        <input
                          type="checkbox"
                          checked={selectedDepts.includes(dept.id)}
                          onChange={() => toggleId(dept.id, setSelectedDepts)}
                          aria-label={t('选择部门 {name}', { name: dept.name })}
                        />
                      </td>
                      <td>
                        <span className="config-name">{dept.name}</span>
                      </td>
                      <td className="num">{dept.sortOrder}</td>
                      <td className="num">{dept.sectionCount}</td>
                      <td className="num">{dept.activeUserCount}</td>
                      <td>
                        {dept.active ? (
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
                        <button
                          type="button"
                          className="row-action"
                          title={t('编辑部门')}
                          aria-label={t('编辑部门 {name}', { name: dept.name })}
                          onClick={() => setDepartmentForm({ open: true, target: dept })}
                        >
                          <Edit3 size={15} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === 'sections' && (
        <section className="panel config-panel" role="tabpanel" aria-label={t('科室管理')}>
          <header className="panel-head">
            <div>
              <h2 className="panel-title">{t('科室管理')}</h2>
              <p className="panel-sub">{t('每个科室隶属于一个部门，例如软件一科、软件二科、硬件开发一科。成员必须归属一个启用中的科室。')}</p>
            </div>
            <div className="config-head-actions">
              <select
                className="select filter-select"
                value={sectionDeptFilter}
                onChange={(event) => setSectionDeptFilter(event.target.value ? Number(event.target.value) : '')}
                aria-label={t('按部门筛选科室')}
              >
                <option value="">{t('全部部门')}</option>
                {departments.map((dept) => (
                  <option key={dept.id} value={dept.id}>
                    {dept.name}
                  </option>
                ))}
              </select>
              <Button
                variant="primary"
                icon={<Plus size={15} />}
                onClick={() => setSectionForm({ open: true, target: null })}
              >
                {t('新增科室')}
              </Button>
            </div>
          </header>
          <ConfigBatchBar
            search={sectionSearch}
            onSearch={setSectionSearch}
            placeholder={t('搜索科室名称或所属部门')}
            selectedCount={selectedSections.length}
            totalCount={filteredSections.length}
            onSelectAll={() => selectAllIds(filteredSections.map((s) => s.id), setSelectedSections)}
            onInvert={() => invertIds(filteredSections.map((s) => s.id), selectedSections, setSelectedSections)}
            onClear={() => setSelectedSections([])}
            onEnable={() => runBatch('section', selectedSections, { setActive: true, active: true })}
            onDisable={() => runBatch('section', selectedSections, { setActive: true, active: false })}
            sortValue={sectionSort}
            onSortChange={setSectionSort}
            onSort={() => runSortBatch('section', selectedSections, sectionSort, () => toast.error(t('排序需为 0-9999 的整数。')))}
            pending={batchMutation.isPending}
          />
          {sectionsQuery.isLoading ? (
            <LoadingPane label={t('正在加载科室…')} />
          ) : sectionsQuery.isError ? (
            <ErrorPane message={getErrorMessage(sectionsQuery.error)} onRetry={() => void sectionsQuery.refetch()} />
          ) : filteredSections.length === 0 ? (
            <EmptyState title={t('没有符合条件的科室')} description={t('换一个关键词或部门试试。')} />
          ) : (
            <div className="table-scroll">
              <table className="data-table config-table">
                <thead>
                  <tr>
                    <th className="checkbox-cell">
                      <input
                        type="checkbox"
                        checked={filteredSections.length > 0 && filteredSections.every((s) => selectedSections.includes(s.id))}
                        onChange={() => selectAllIds(filteredSections.map((s) => s.id), setSelectedSections)}
                        aria-label={t('全选科室')}
                      />
                    </th>
                    <th>{t('科室名称')}</th>
                    <th>{t('所属部门')}</th>
                    <th className="num">{t('排序')}</th>
                    <th className="num">{t('启用成员')}</th>
                    <th>{t('状态')}</th>
                    <th className="th-actions">{t('操作')}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSections.map((section) => (
                    <tr key={section.id} className={`${section.active ? '' : 'row-inactive'} ${selectedSections.includes(section.id) ? 'row-selected' : ''}`}>
                      <td className="checkbox-cell">
                        <input
                          type="checkbox"
                          checked={selectedSections.includes(section.id)}
                          onChange={() => toggleId(section.id, setSelectedSections)}
                          aria-label={t('选择科室 {name}', { name: section.name })}
                        />
                      </td>
                      <td>
                        <span className="config-name">{section.name}</span>
                      </td>
                      <td>{section.departmentName}</td>
                      <td className="num">{section.sortOrder}</td>
                      <td className="num">{section.activeUserCount}</td>
                      <td>
                        {section.active ? (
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
                        <button
                          type="button"
                          className="row-action"
                          title={t('编辑科室')}
                          aria-label={t('编辑科室 {name}', { name: section.name })}
                          onClick={() => setSectionForm({ open: true, target: section })}
                        >
                          <Edit3 size={15} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === 'projects' && (
        <section className="panel config-panel" role="tabpanel" aria-label={t('项目管理')}>
          <header className="panel-head">
            <div>
              <h2 className="panel-title">{t('项目管理')}</h2>
              <p className="panel-sub">{t('以项目为单位整体配置客户名称、项目代号、项目编号；配置后创建任务时可选择所属项目，并在任务、看板、工时日志与系统报表中关联显示。')}</p>
            </div>
            <Button
              variant="primary"
              icon={<Plus size={15} />}
              onClick={() => setProjectForm({ open: true, target: null })}
            >
              {t('新增项目')}
            </Button>
          </header>
          <ConfigBatchBar
            search={projectSearch}
            onSearch={setProjectSearch}
            placeholder={t('搜索客户名称、项目代号或项目编号')}
            selectedCount={selectedProjects.length}
            totalCount={filteredProjects.length}
            onSelectAll={() => selectAllIds(filteredProjects.map((p) => p.id), setSelectedProjects)}
            onInvert={() => invertIds(filteredProjects.map((p) => p.id), selectedProjects, setSelectedProjects)}
            onClear={() => setSelectedProjects([])}
            onEnable={() => runBatch('project', selectedProjects, { setActive: true, active: true })}
            onDisable={() => runBatch('project', selectedProjects, { setActive: true, active: false })}
            sortValue={projectSort}
            onSortChange={setProjectSort}
            onSort={() => runSortBatch('project', selectedProjects, projectSort, () => toast.error(t('排序需为 0-9999 的整数。')))}
            pending={batchMutation.isPending}
          />
          {projectsQuery.isLoading ? (
            <LoadingPane label={t('正在加载项目…')} />
          ) : projectsQuery.isError ? (
            <ErrorPane message={getErrorMessage(projectsQuery.error)} onRetry={() => void projectsQuery.refetch()} />
          ) : filteredProjects.length === 0 ? (
            <EmptyState title={t('没有符合条件的项目')} description={t('换一个关键词试试。')} />
          ) : (
            <div className="table-scroll">
              <table className="data-table config-table">
                <thead>
                  <tr>
                    <th className="checkbox-cell">
                      <input
                        type="checkbox"
                        checked={filteredProjects.length > 0 && filteredProjects.every((p) => selectedProjects.includes(p.id))}
                        onChange={() => selectAllIds(filteredProjects.map((p) => p.id), setSelectedProjects)}
                        aria-label={t('全选项目')}
                      />
                    </th>
                    <th>{t('客户名称')}</th>
                    <th>{t('项目代号')}</th>
                    <th>{t('项目编号')}</th>
                    <th className="num">{t('排序')}</th>
                    <th className="num">{t('关联任务')}</th>
                    <th>{t('状态')}</th>
                    <th className="th-actions">{t('操作')}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredProjects.map((project) => (
                    <tr key={project.id} className={`${project.active ? '' : 'row-inactive'} ${selectedProjects.includes(project.id) ? 'row-selected' : ''}`}>
                      <td className="checkbox-cell">
                        <input
                          type="checkbox"
                          checked={selectedProjects.includes(project.id)}
                          onChange={() => toggleId(project.id, setSelectedProjects)}
                          aria-label={t('选择项目 {name}', { name: `${project.customerName} ${project.projectCode}` })}
                        />
                      </td>
                      <td><span className="config-name">{project.customerName}</span></td>
                      <td>{project.projectCode}</td>
                      <td>{project.projectNumber}</td>
                      <td className="num">{project.sortOrder}</td>
                      <td className="num">{project.taskCount}</td>
                      <td>
                        {project.active ? (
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
                        <button
                          type="button"
                          className="row-action"
                          title={t('编辑项目')}
                          aria-label={t('编辑项目 {name}', { name: `${project.customerName} ${project.projectCode}` })}
                          onClick={() => setProjectForm({ open: true, target: project })}
                        >
                          <Edit3 size={15} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === 'meetingTypes' && (
        <section className="panel config-panel" role="tabpanel" aria-label={t('会议类型')}>
          <header className="panel-head">
            <div>
              <h2 className="panel-title">{t('会议类型')}</h2>
              <p className="panel-sub">{t('配置新建会议纪要时「会议类型」下拉选项；仅启用的会议类型可供选择，停用后历史纪要仍保留原类型名称。')}</p>
            </div>
            <Button
              variant="primary"
              icon={<Plus size={15} />}
              onClick={() => setMeetingTypeForm({ open: true, target: null })}
            >
              {t('新增会议类型')}
            </Button>
          </header>
          <ConfigBatchBar
            search={meetingTypeSearch}
            onSearch={setMeetingTypeSearch}
            placeholder={t('搜索会议类型名称')}
            selectedCount={selectedMeetingTypes.length}
            totalCount={filteredMeetingTypes.length}
            onSelectAll={() => selectAllIds(filteredMeetingTypes.map((type) => type.id), setSelectedMeetingTypes)}
            onInvert={() => invertIds(filteredMeetingTypes.map((type) => type.id), selectedMeetingTypes, setSelectedMeetingTypes)}
            onClear={() => setSelectedMeetingTypes([])}
            onEnable={() => runBatch('meetingType', selectedMeetingTypes, { setActive: true, active: true })}
            onDisable={() => runBatch('meetingType', selectedMeetingTypes, { setActive: true, active: false })}
            sortValue={meetingTypeSort}
            onSortChange={setMeetingTypeSort}
            onSort={() => runSortBatch('meetingType', selectedMeetingTypes, meetingTypeSort, () => toast.error(t('排序需为 0-9999 的整数。')))}
            pending={batchMutation.isPending}
          />
          {meetingTypesQuery.isLoading ? (
            <LoadingPane label={t('正在加载会议类型…')} />
          ) : meetingTypesQuery.isError ? (
            <ErrorPane message={getErrorMessage(meetingTypesQuery.error)} onRetry={() => void meetingTypesQuery.refetch()} />
          ) : filteredMeetingTypes.length === 0 ? (
            <EmptyState title={t('没有符合条件的会议类型')} description={t('换一个关键词试试。')} />
          ) : (
            <div className="table-scroll">
              <table className="data-table config-table">
                <thead>
                  <tr>
                    <th className="checkbox-cell">
                      <input
                        type="checkbox"
                        checked={filteredMeetingTypes.length > 0 && filteredMeetingTypes.every((type) => selectedMeetingTypes.includes(type.id))}
                        onChange={() => selectAllIds(filteredMeetingTypes.map((type) => type.id), setSelectedMeetingTypes)}
                        aria-label={t('全选会议类型')}
                      />
                    </th>
                    <th>{t('会议类型名称')}</th>
                    <th className="num">{t('排序')}</th>
                    <th className="num">{t('引用会议数')}</th>
                    <th>{t('状态')}</th>
                    <th className="th-actions">{t('操作')}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredMeetingTypes.map((type) => (
                    <tr key={type.id} className={`${type.active ? '' : 'row-inactive'} ${selectedMeetingTypes.includes(type.id) ? 'row-selected' : ''}`}>
                      <td className="checkbox-cell">
                        <input
                          type="checkbox"
                          checked={selectedMeetingTypes.includes(type.id)}
                          onChange={() => toggleId(type.id, setSelectedMeetingTypes)}
                          aria-label={t('选择会议类型 {name}', { name: type.name })}
                        />
                      </td>
                      <td>
                        <span className="config-name">{type.name}</span>
                        {type.isSystem && <span className="config-system-tag">{t('系统内置')}</span>}
                      </td>
                      <td className="num">{type.sortOrder}</td>
                      <td className="num">{type.meetingCount}</td>
                      <td>
                        {type.active ? (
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
                        <button
                          type="button"
                          className="row-action"
                          title={t('编辑会议类型')}
                          aria-label={t('编辑会议类型 {name}', { name: type.name })}
                          onClick={() => setMeetingTypeForm({ open: true, target: type })}
                        >
                          <Edit3 size={15} />
                        </button>
                        {!type.isSystem && (
                          <button
                            type="button"
                            className="row-action row-action-danger"
                            title={type.meetingCount > 0 ? t('已被会议引用，不能删除，可停用') : t('删除会议类型')}
                            aria-label={t('删除会议类型 {name}', { name: type.name })}
                            disabled={type.meetingCount > 0 || deleteMeetingTypeMutation.isPending}
                            onClick={() => {
                              setDeleteMeetingTypeError('');
                              setDeleteMeetingType(type);
                            }}
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === 'lessons' && <LessonsConfigPanel />}

      {tab === 'contact' && (
        <ContactSettingsPanel
          loading={settingsQuery.isLoading}
          error={settingsQuery.isError ? getErrorMessage(settingsQuery.error) : ''}
          onRetry={() => void settingsQuery.refetch()}
          initial={settingsQuery.data ?? null}
          onSaved={(saved) => {
            queryClient.setQueryData(['config', 'settings'], saved);
            queryClient.invalidateQueries({ queryKey: ['system', 'contact'] });
            toast.success(t('联系信息已保存，已同步到「联系我们」页面与登录页'));
          }}
        />
      )}

      {tab === 'roleConfigs' && (
        <section className="panel config-panel" role="tabpanel" aria-label={t('角色管理')}>
          <header className="panel-head">
            <div>
              <h2 className="panel-title">{t('角色管理')}</h2>
              <p className="panel-sub">{t('配置成员管理「角色」下拉选项（如部门经理、总监等）；每个角色绑定一个权限级别模板，权限按级别生效。停用后不再出现在新分配角色的下拉选项中，历史成员仍显示原角色名称。')}</p>
            </div>
            <Button
              variant="primary"
              icon={<Plus size={15} />}
              onClick={() => setRoleForm({ open: true, target: null })}
            >
              {t('新增角色')}
            </Button>
          </header>
          <ConfigBatchBar
            search={roleSearch}
            onSearch={setRoleSearch}
            placeholder={t('搜索角色名称、编码或权限级别')}
            selectedCount={selectedRoles.length}
            totalCount={filteredRoles.length}
            onSelectAll={() => selectAllIds(filteredRoles.map((role) => role.id), setSelectedRoles)}
            onInvert={() => invertIds(filteredRoles.map((role) => role.id), selectedRoles, setSelectedRoles)}
            onClear={() => setSelectedRoles([])}
            onEnable={() => runBatch('role', selectedRoles, { setActive: true, active: true })}
            onDisable={() => runBatch('role', selectedRoles, { setActive: true, active: false })}
            sortValue={roleSort}
            onSortChange={setRoleSort}
            onSort={() => runSortBatch('role', selectedRoles, roleSort, () => toast.error(t('排序需为 0-9999 的整数。')))}
            pending={batchMutation.isPending}
          />
          {rolesConfigQuery.isLoading ? (
            <LoadingPane label={t('正在加载角色…')} />
          ) : rolesConfigQuery.isError ? (
            <ErrorPane message={getErrorMessage(rolesConfigQuery.error)} onRetry={() => void rolesConfigQuery.refetch()} />
          ) : filteredRoles.length === 0 ? (
            <EmptyState title={t('没有符合条件的角色')} description={t('换一个关键词试试。')} />
          ) : (
            <div className="table-scroll">
              <table className="data-table config-table">
                <thead>
                  <tr>
                    <th className="checkbox-cell">
                      <input
                        type="checkbox"
                        checked={filteredRoles.length > 0 && filteredRoles.every((role) => selectedRoles.includes(role.id))}
                        onChange={() => selectAllIds(filteredRoles.map((role) => role.id), setSelectedRoles)}
                        aria-label={t('全选角色')}
                      />
                    </th>
                    <th>{t('角色名称')}</th>
                    <th>{t('权限级别')}</th>
                    <th className="num">{t('排序')}</th>
                    <th className="num">{t('成员数')}</th>
                    <th>{t('状态')}</th>
                    <th className="th-actions">{t('操作')}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRoles.map((role) => (
                    <tr key={role.id} className={`${role.active ? '' : 'row-inactive'} ${selectedRoles.includes(role.id) ? 'row-selected' : ''}`}>
                      <td className="checkbox-cell">
                        <input
                          type="checkbox"
                          checked={selectedRoles.includes(role.id)}
                          onChange={() => toggleId(role.id, setSelectedRoles)}
                          aria-label={t('选择角色 {name}', { name: role.name })}
                        />
                      </td>
                      <td>
                        <span className={rolePillClass(rolesConfig, role.code)}>{roleLabel(role.code, role.name)}</span>
                        {role.isSystem && <span className="config-system-tag">{t('系统内置')}</span>}
                        <span className="config-role-code">{role.code}</span>
                      </td>
                      <td>{roleLevelLabel(role.level)}</td>
                      <td className="num">{role.sortOrder}</td>
                      <td className="num">{role.userCount}</td>
                      <td>
                        {role.active ? (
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
                        <button
                          type="button"
                          className="row-action"
                          title={t('编辑角色')}
                          aria-label={t('编辑角色 {name}', { name: role.name })}
                          onClick={() => setRoleForm({ open: true, target: role })}
                        >
                          <Edit3 size={15} />
                        </button>
                        {!role.isSystem && (
                          <button
                            type="button"
                            className="row-action row-action-danger"
                            title={role.userCount > 0 ? t('已被成员引用，不能删除，可停用') : t('删除角色')}
                            aria-label={t('删除角色 {name}', { name: role.name })}
                            disabled={role.userCount > 0 || deleteRoleMutation.isPending}
                            onClick={() => {
                              setDeleteRoleError('');
                              setDeleteRole(role);
                            }}
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === 'roles' && (
        <section className="panel config-panel" role="tabpanel" aria-label={t('角色与口径说明')}>
          <header className="panel-head">
            <div>
              <h2 className="panel-title">{t('角色与权限说明')}</h2>
              <p className="panel-sub">{t('系统内置管理员、部门经理、成员三个权限级别模板；自定义角色请在「角色管理」中新增并绑定权限级别，成员角色请前往「成员管理」调整。')}</p>
            </div>
          </header>
          <div className="config-roles">
            {(['admin', 'manager', 'member'] as const).map((role) => (
              <div key={role} className="config-role-card">
                <span className={`role-pill role-${role}`}>{roleLabel(role)}</span>
                <ul className="config-role-list">
                  {role === 'admin' && (
                    <>
                      <li>{t('查看与操作全部部门任务，创建、改派、流转与删除任意任务')}</li>
                      <li>{t('管理成员账号、部门与科室，修改或复位任意成员密码')}</li>
                      <li>{t('修改「联系我们」展示信息与查看全部系统报表、导出 Excel / PDF')}</li>
                      <li>{t('刷新全量敏捷看板快照')}</li>
                    </>
                  )}
                  {role === 'manager' && (
                    <>
                      <li>{t('创建与改派本部门任务，流转本部门任务状态')}</li>
                      <li>{t('刷新本部门敏捷看板快照，查看全部报表并导出')}</li>
                      <li>{t('维护自己负责的任务与个人工时')}</li>
                    </>
                  )}
                  {role === 'member' && (
                    <>
                      <li>{t('查看全员敏捷看板与个人趋势图')}</li>
                      <li>{t('流转自己负责的任务状态，填写、修改与删除自己的工时日志')}</li>
                      <li>{t('查看系统报表、工时汇总与联系我们')}</li>
                    </>
                  )}
                </ul>
              </div>
            ))}
          </div>
          <div className="config-facts">
            <h3 className="config-subtitle">
              <Info size={15} aria-hidden="true" /> {t('固定口径（只读）')}
            </h3>
            <dl className="config-fact-grid">
              <div>
                <dt>{t('角色配置')}</dt>
                <dd>{t('在「角色管理」维护成员管理的角色下拉选项；每个角色绑定 admin / manager / member 权限级别，启用角色可被选择，内置角色不可删除')}</dd>
              </div>
              <div>
                <dt>{t('工时唯一真相源')}</dt>
                <dd>{t('work_logs；任务实际工时由数据库触发器自动汇总，禁止直接改写')}</dd>
              </div>
              <div>
                <dt>{t('看板快照刷新')}</dt>
                <dd>{t('后台任务每 60 秒刷新一次；看板读取物化快照 board_snapshots')}</dd>
              </div>
              <div>
                <dt>{t('时区口径')}</dt>
                <dd>Asia/Shanghai (UTC+8)</dd>
              </div>
              <div>
                <dt>{t('趋势 / 报表归集口径')}</dt>
                <dd>{t('任务按截止日期归集（任务数、已完成数、计划工时）；工时按 log_date 归集（实际工时、记录数）')}</dd>
              </div>
              <div>
                <dt>{t('查询范围上限')}</dt>
                <dd>{t('个人趋势最多 3660 天；系统报表按日/自定义最多 366 天，按月/按年最多 1825 天')}</dd>
              </div>
              <div>
                <dt>{t('导出格式')}</dt>
                <dd>{t('系统报表：Excel (.xlsx) 多工作表 / PDF (.pdf) A4 横向报告；会议纪要与待办：Excel (.xlsx) 三个工作表 / Word (.docx)')}</dd>
              </div>
            </dl>
          </div>
        </section>
      )}

      <DepartmentFormModal
        open={departmentForm.open}
        target={departmentForm.target}
        onClose={() => setDepartmentForm({ open: false, target: null })}
        onSaved={() => {
          refreshOrg();
          toast.success(departmentForm.target ? t('部门已更新') : t('部门已创建'));
          setDepartmentForm({ open: false, target: null });
        }}
      />

      <SectionFormModal
        open={sectionForm.open}
        target={sectionForm.target}
        departments={departments}
        defaultDepartmentId={sectionDeptFilter || undefined}
        onClose={() => setSectionForm({ open: false, target: null })}
        onSaved={() => {
          refreshOrg();
          toast.success(sectionForm.target ? t('科室已更新') : t('科室已创建'));
          setSectionForm({ open: false, target: null });
        }}
      />

      <ProjectFormModal
        open={projectForm.open}
        target={projectForm.target}
        onClose={() => setProjectForm({ open: false, target: null })}
        onSaved={() => {
          refreshOrg();
          toast.success(projectForm.target ? t('项目已更新') : t('项目已创建'));
          setProjectForm({ open: false, target: null });
        }}
      />

      <MeetingTypeFormModal
        open={meetingTypeForm.open}
        target={meetingTypeForm.target}
        onClose={() => setMeetingTypeForm({ open: false, target: null })}
        onSaved={() => {
          refreshMeetingTypes();
          toast.success(meetingTypeForm.target ? t('会议类型已更新') : t('会议类型已创建'));
          setMeetingTypeForm({ open: false, target: null });
        }}
      />

      <RoleFormModal
        open={roleForm.open}
        target={roleForm.target}
        onClose={() => setRoleForm({ open: false, target: null })}
        onSaved={() => {
          refreshRoles();
          toast.success(roleForm.target ? t('角色已更新') : t('角色已创建'));
          setRoleForm({ open: false, target: null });
        }}
      />

      <ConfirmDialog
        open={deleteMeetingType !== null}
        title={t('删除会议类型')}
        description={deleteMeetingType ? t('确认删除会议类型「{name}」？删除后不可恢复。', { name: deleteMeetingType.name }) : undefined}
        confirmLabel={t('确认删除')}
        danger
        pending={deleteMeetingTypeMutation.isPending}
        onCancel={() => {
          if (!deleteMeetingTypeMutation.isPending) {
            setDeleteMeetingType(null);
            setDeleteMeetingTypeError('');
          }
        }}
        onConfirm={() => {
          if (deleteMeetingType) deleteMeetingTypeMutation.mutate(deleteMeetingType.id);
        }}
      >
        {deleteMeetingTypeError && <p className="confirm-error" role="alert">{deleteMeetingTypeError}</p>}
      </ConfirmDialog>

      <ConfirmDialog
        open={deleteRole !== null}
        title={t('删除角色')}
        description={deleteRole ? t('确认删除角色「{name}」？删除后成员管理中将不再出现该角色选项，且不可恢复。', { name: deleteRole.name }) : undefined}
        confirmLabel={t('确认删除')}
        danger
        pending={deleteRoleMutation.isPending}
        onCancel={() => {
          if (!deleteRoleMutation.isPending) {
            setDeleteRole(null);
            setDeleteRoleError('');
          }
        }}
        onConfirm={() => {
          if (deleteRole) deleteRoleMutation.mutate(deleteRole.id);
        }}
      >
        {deleteRoleError && <p className="confirm-error" role="alert">{deleteRoleError}</p>}
      </ConfirmDialog>
    </div>
  );
}

function ContactSettingsPanel({
  loading,
  error,
  onRetry,
  initial,
  onSaved,
}: {
  loading: boolean;
  error: string;
  onRetry: () => void;
  initial: { developerName: string; email: string } | null;
  onSaved: (saved: { developerName: string; email: string }) => void;
}) {
  const { t } = useI18n();
  const [developerName, setDeveloperName] = useState('');
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!initial) return;
    setDeveloperName(initial.developerName);
    setEmail(initial.email);
  }, [initial]);

  const mutation = useMutation({
    mutationFn: () => configApi.updateSettings({ developerName: developerName.trim(), email: email.trim() }),
    onSuccess: (saved) => onSaved(saved),
    onError: (err) => setFormError(getErrorMessage(err)),
  });

  if (loading) return <LoadingPane label={t('正在加载联系信息…')} />;
  if (error) return <ErrorPane message={error} onRetry={onRetry} />;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    if (!developerName.trim()) {
      setEmailError('');
      setFormError(t('请填写开发者姓名。'));
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setEmailError(t('请填写有效的联系邮箱。'));
      return;
    }
    setEmailError('');
    mutation.mutate();
  };

  return (
    <section className="panel config-panel" role="tabpanel" aria-label={t('联系信息')}>
      <header className="panel-head">
        <div>
          <h2 className="panel-title">{t('联系信息（联系我们）')}</h2>
          <p className="panel-sub">{t('展示在「联系我们」页面与登录页底部。默认开发者：刘昌元，邮箱 liuchangyuan@btl-auto.com。')}</p>
        </div>
      </header>
      <div className="contact-settings-grid">
        <form className="form-grid contact-settings-form" onSubmit={handleSubmit} noValidate>
          {formError && (
            <div className="form-error span-2" role="alert">
              <AlertCircle size={16} aria-hidden="true" />
              <span>{formError}</span>
            </div>
          )}
          <Field label={t('开发者姓名')} required className="span-2">
            <input
              className="input"
              value={developerName}
              onChange={(event) => setDeveloperName(event.target.value)}
              maxLength={64}
              placeholder={t('例如：刘昌元')}
            />
          </Field>
          <Field label={t('联系邮箱')} required error={emailError} className="span-2">
            <input
              className="input"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              maxLength={128}
              placeholder="name@example.com"
            />
          </Field>
          <div className="span-2 contact-settings-actions">
            <Button
              variant="primary"
              type="submit"
              loading={mutation.isPending}
              icon={<Save size={15} />}
            >
              {t('保存联系信息')}
            </Button>
          </div>
        </form>
        <aside className="contact-preview" aria-label={t('展示预览')}>
          <span className="contact-preview-label">{t('展示预览')}</span>
          <div className="contact-preview-card">
            <span className="contact-preview-eyebrow">{t('系统开发者')}</span>
            <p className="contact-preview-name">{developerName.trim() || '—'}</p>
            <a
              className="contact-preview-email"
              href={email.trim() ? `mailto:${email.trim()}` : undefined}
              onClick={(event) => {
                if (!email.trim()) event.preventDefault();
              }}
            >
              <Mail size={15} aria-hidden="true" />
              {email.trim() || '—'}
            </a>
          </div>
          <p className="contact-preview-hint">
            <Check size={13} aria-hidden="true" />
            {t('保存后立即同步到成员可见的「联系我们」页面。')}
          </p>
        </aside>
      </div>
    </section>
  );
}

function MeetingTypeFormModal({
  open,
  target,
  onClose,
  onSaved,
}: {
  open: boolean;
  target: MeetingTypeAdmin | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const isEdit = Boolean(target);
  const [name, setName] = useState('');
  const [sortOrder, setSortOrder] = useState('0');
  const [active, setActive] = useState(true);
  const [formError, setFormError] = useState('');
  const [nameError, setNameError] = useState('');

  useEffect(() => {
    if (!open) return;
    setName(target?.name ?? '');
    setSortOrder(String(target?.sortOrder ?? 0));
    setActive(target?.active ?? true);
    setFormError('');
    setNameError('');
  }, [open, target]);

  const mutation = useMutation({
    mutationFn: () => {
      const payload = { name: name.trim(), sortOrder: Number(sortOrder) || 0, active };
      return isEdit && target
        ? configApi.updateMeetingType(target.id, payload)
        : configApi.createMeetingType(payload);
    },
    onSuccess: onSaved,
    onError: (error) => setFormError(getErrorMessage(error)),
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    if (!name.trim()) {
      setNameError(t('请填写会议类型名称。'));
      return;
    }
    if (name.trim().length > 64) {
      setNameError(t('会议类型名称不能超过 64 个字符。'));
      return;
    }
    const order = Number(sortOrder);
    if (!Number.isInteger(order) || order < 0 || order > 9999) {
      setFormError(t('排序需为 0-9999 的整数。'));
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
      title={isEdit ? t('编辑会议类型') : t('新增会议类型')}
      description={
        isEdit
          ? t('修改名称后历史会议纪要会同步显示新名称；停用后新建与编辑会议时不再出现在下拉选项中。')
          : t('新增的会议类型启用后会出现在新建会议纪要的「会议类型」下拉选项中。')
      }
      size="sm"
      busy={mutation.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            {t('取消')}
          </Button>
          <Button variant="primary" type="submit" form="meeting-type-form" loading={mutation.isPending}>
            {isEdit ? t('保存修改') : t('创建会议类型')}
          </Button>
        </>
      }
    >
      <form id="meeting-type-form" className="form-grid" onSubmit={handleSubmit} noValidate>
        {formError && (
          <div className="form-error span-2" role="alert">
            <AlertCircle size={16} aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}
        <Field label={t('会议类型名称')} required error={nameError} className="span-2">
          <input
            className="input"
            data-autofocus="true"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={64}
            placeholder={t('例如：客户评审会')}
          />
        </Field>
        <Field label={t('排序')} hint={t('数字越小越靠前（0-9999）')}>
          <input
            className="input"
            type="number"
            min={0}
            max={9999}
            value={sortOrder}
            onChange={(event) => setSortOrder(event.target.value)}
          />
        </Field>
        <div className="field">
          <span className="field-label">{t('状态')}</span>
          <label className="checkbox-row">
            <input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} />
            <span>
              <span className="checkbox-title">{t('启用中')}</span>
              <span className="checkbox-hint">{t('停用后新建会议不能再选择该会议类型。')}</span>
            </span>
          </label>
        </div>
      </form>
    </Modal>
  );
}

function RoleFormModal({
  open,
  target,
  onClose,
  onSaved,
}: {
  open: boolean;
  target: RoleAdmin | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const isEdit = Boolean(target);
  const [name, setName] = useState('');
  const [level, setLevel] = useState<RoleLevel>('member');
  const [sortOrder, setSortOrder] = useState('0');
  const [active, setActive] = useState(true);
  const [formError, setFormError] = useState('');
  const [nameError, setNameError] = useState('');

  useEffect(() => {
    if (!open) return;
    setName(target?.name ?? '');
    setLevel(target?.level ?? 'member');
    setSortOrder(String(target?.sortOrder ?? 0));
    setActive(target?.active ?? true);
    setFormError('');
    setNameError('');
  }, [open, target]);

  const levelLocked = Boolean(isEdit && target?.isSystem);
  const selectedLevelHint = ROLE_LEVEL_OPTIONS.find((item) => item.value === level)?.hint ?? '';

  const mutation = useMutation({
    mutationFn: () => {
      const payload: SaveRolePayload = {
        name: name.trim(),
        level,
        sortOrder: Number(sortOrder) || 0,
        active,
      };
      return isEdit && target ? configApi.updateRole(target.id, payload) : configApi.createRole(payload);
    },
    onSuccess: onSaved,
    onError: (error) => setFormError(getErrorMessage(error)),
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    if (!name.trim()) {
      setNameError(t('请填写角色名称。'));
      return;
    }
    if (name.trim().length > 64) {
      setNameError(t('角色名称不能超过 64 个字符。'));
      return;
    }
    const order = Number(sortOrder);
    if (!Number.isInteger(order) || order < 0 || order > 9999) {
      setFormError(t('排序需为 0-9999 的整数。'));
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
      title={isEdit ? t('编辑角色') : t('新增角色')}
      description={
        isEdit
          ? t('修改角色名称、权限级别、排序或启用状态；修改权限级别后该角色下成员需重新登录生效。')
          : t('新增的角色启用后会出现在「成员管理」的角色下拉选项中，并按所绑定的权限级别生效。')
      }
      size="sm"
      busy={mutation.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            {t('取消')}
          </Button>
          <Button variant="primary" type="submit" form="role-form" loading={mutation.isPending}>
            {isEdit ? t('保存修改') : t('创建角色')}
          </Button>
        </>
      }
    >
      <form id="role-form" className="form-grid" onSubmit={handleSubmit} noValidate>
        {formError && (
          <div className="form-error span-2" role="alert">
            <AlertCircle size={16} aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}
        <Field label={t('角色名称')} required error={nameError} className="span-2">
          <input
            className="input"
            data-autofocus="true"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={64}
            placeholder={t('例如：技术总监、测试经理')}
          />
        </Field>
        <Field
          label={t('权限级别')}
          required
          className="span-2"
          hint={
            levelLocked
              ? t('内置角色的权限级别固定，不能修改；可修改名称、排序或启用状态。')
              : `${t('权限按级别生效：')}${t(selectedLevelHint)}`
          }
        >
          <select
            className="select"
            value={level}
            disabled={levelLocked}
            onChange={(event) => setLevel(event.target.value as RoleLevel)}
          >
            {ROLE_LEVEL_OPTIONS.map((item) => (
              <option key={item.value} value={item.value}>
                {t(item.label)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('排序')} hint={t('数字越小越靠前（0-9999）')}>
          <input
            className="input"
            type="number"
            min={0}
            max={9999}
            value={sortOrder}
            onChange={(event) => setSortOrder(event.target.value)}
          />
        </Field>
        <div className="field">
          <span className="field-label">{t('状态')}</span>
          <label className="checkbox-row">
            <input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} />
            <span>
              <span className="checkbox-title">{t('启用中')}</span>
              <span className="checkbox-hint">{t('停用后新建成员不能再选择该角色，历史成员仍保留原角色名称。')}</span>
            </span>
          </label>
        </div>
      </form>
    </Modal>
  );
}

function DepartmentFormModal({
  open,
  target,
  onClose,
  onSaved,
}: {
  open: boolean;
  target: DepartmentAdmin | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const isEdit = Boolean(target);
  const [name, setName] = useState('');
  const [sortOrder, setSortOrder] = useState('0');
  const [active, setActive] = useState(true);
  const [formError, setFormError] = useState('');
  const [nameError, setNameError] = useState('');

  useEffect(() => {
    if (!open) return;
    setName(target?.name ?? '');
    setSortOrder(String(target?.sortOrder ?? 0));
    setActive(target?.active ?? true);
    setFormError('');
    setNameError('');
  }, [open, target]);

  const mutation = useMutation({
    mutationFn: () => {
      const payload = {
        name: name.trim(),
        sortOrder: Number(sortOrder) || 0,
        active,
      };
      return isEdit && target ? configApi.updateDepartment(target.id, payload) : configApi.createDepartment(payload);
    },
    onSuccess: onSaved,
    onError: (error) => setFormError(getErrorMessage(error)),
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    if (!name.trim()) {
      setNameError(t('请填写部门名称。'));
      return;
    }
    if (name.trim().length > 64) {
      setNameError(t('部门名称不能超过 64 个字符。'));
      return;
    }
    const order = Number(sortOrder);
    if (!Number.isInteger(order) || order < 0 || order > 9999) {
      setFormError(t('排序需为 0-9999 的整数。'));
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
      title={isEdit ? t('编辑部门') : t('新增部门')}
      description={
        isEdit
          ? t('停用部门或修改名称不会改变成员的历史任务与工时归属；停用前需先迁移该部门启用成员与启用科室。')
          : t('新部门创建后处于启用状态，可继续在「科室管理」中为其添加科室。')
      }
      size="sm"
      busy={mutation.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            {t('取消')}
          </Button>
          <Button variant="primary" type="submit" form="department-form" loading={mutation.isPending}>
            {isEdit ? t('保存修改') : t('创建部门')}
          </Button>
        </>
      }
    >
      <form id="department-form" className="form-grid" onSubmit={handleSubmit} noValidate>
        {formError && (
          <div className="form-error span-2" role="alert">
            <AlertCircle size={16} aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}
        <Field label={t('部门名称')} required error={nameError} className="span-2">
          <input
            className="input"
            data-autofocus="true"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={64}
            placeholder={t('例如：软件开发部')}
          />
        </Field>
        <Field label={t('排序')} hint={t('数字越小越靠前（0-9999）')}>
          <input
            className="input"
            type="number"
            min={0}
            max={9999}
            value={sortOrder}
            onChange={(event) => setSortOrder(event.target.value)}
          />
        </Field>
        <div className="field">
          <span className="field-label">{t('状态')}</span>
          <label className="checkbox-row">
            <input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} />
            <span>
              <span className="checkbox-title">{t('启用中')}</span>
              <span className="checkbox-hint">{t('停用后不再出现在新增成员/筛选下拉中。')}</span>
            </span>
          </label>
        </div>
      </form>
    </Modal>
  );
}

function SectionFormModal({
  open,
  target,
  departments,
  defaultDepartmentId,
  onClose,
  onSaved,
}: {
  open: boolean;
  target: SectionAdmin | null;
  departments: DepartmentAdmin[];
  defaultDepartmentId?: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const isEdit = Boolean(target);
  const [departmentId, setDepartmentId] = useState(0);
  const [name, setName] = useState('');
  const [sortOrder, setSortOrder] = useState('0');
  const [active, setActive] = useState(true);
  const [formError, setFormError] = useState('');
  const [nameError, setNameError] = useState('');

  useEffect(() => {
    if (!open) return;
    const fallbackDept = departments.find((dept) => dept.active)?.id ?? departments[0]?.id ?? 0;
    setDepartmentId(target?.departmentId ?? defaultDepartmentId ?? fallbackDept);
    setName(target?.name ?? '');
    setSortOrder(String(target?.sortOrder ?? 0));
    setActive(target?.active ?? true);
    setFormError('');
    setNameError('');
  }, [open, target, departments, defaultDepartmentId]);

  const mutation = useMutation({
    mutationFn: () => {
      const payload = {
        departmentId,
        name: name.trim(),
        sortOrder: Number(sortOrder) || 0,
        active,
      };
      return isEdit && target ? configApi.updateSection(target.id, payload) : configApi.createSection(payload);
    },
    onSuccess: onSaved,
    onError: (error) => setFormError(getErrorMessage(error)),
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    if (!departmentId) {
      setFormError(t('请选择所属部门。'));
      return;
    }
    if (!name.trim()) {
      setNameError(t('请填写科室名称。'));
      return;
    }
    if (name.trim().length > 64) {
      setNameError(t('科室名称不能超过 64 个字符。'));
      return;
    }
    const order = Number(sortOrder);
    if (!Number.isInteger(order) || order < 0 || order > 9999) {
      setFormError(t('排序需为 0-9999 的整数。'));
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
      title={isEdit ? t('编辑科室') : t('新增科室')}
      description={
        isEdit
          ? t('调整科室所属部门后，该科室成员的部门与科室归属会同步更新到其任务、工时与看板快照。')
          : t('同一部门下的科室名称不能重复；每个成员必须归属一个启用中的科室。')
      }
      size="sm"
      busy={mutation.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            {t('取消')}
          </Button>
          <Button variant="primary" type="submit" form="section-form" loading={mutation.isPending}>
            {isEdit ? t('保存修改') : t('创建科室')}
          </Button>
        </>
      }
    >
      <form id="section-form" className="form-grid" onSubmit={handleSubmit} noValidate>
        {formError && (
          <div className="form-error span-2" role="alert">
            <AlertCircle size={16} aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}
        <Field label={t('所属部门')} required className="span-2">
          <select
            className="select"
            value={departmentId}
            onChange={(event) => setDepartmentId(Number(event.target.value))}
          >
            <option value={0} disabled>
              {t('请选择部门')}
            </option>
            {departments.map((dept) => (
              <option key={dept.id} value={dept.id}>
                {dept.name}
                {dept.active ? '' : ` (${t('已停用')})`}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('科室名称')} required error={nameError} className="span-2">
          <input
            className="input"
            data-autofocus="true"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={64}
            placeholder={t('例如：软件一科')}
          />
        </Field>
        <Field label={t('排序')} hint={t('数字越小越靠前（0-9999）')}>
          <input
            className="input"
            type="number"
            min={0}
            max={9999}
            value={sortOrder}
            onChange={(event) => setSortOrder(event.target.value)}
          />
        </Field>
        <div className="field">
          <span className="field-label">{t('状态')}</span>
          <label className="checkbox-row">
            <input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} />
            <span>
              <span className="checkbox-title">{t('启用中')}</span>
              <span className="checkbox-hint">{t('停用后不能再分配给成员。')}</span>
            </span>
          </label>
        </div>
      </form>
    </Modal>
  );
}


function ProjectFormModal({
  open,
  target,
  onClose,
  onSaved,
}: {
  open: boolean;
  target: ProjectAdmin | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const isEdit = Boolean(target);
  const [customerName, setCustomerName] = useState('');
  const [projectCode, setProjectCode] = useState('');
  const [projectNumber, setProjectNumber] = useState('');
  const [sortOrder, setSortOrder] = useState('0');
  const [active, setActive] = useState(true);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ customerName?: string; projectCode?: string; projectNumber?: string }>({});

  useEffect(() => {
    if (!open) return;
    setCustomerName(target?.customerName ?? '');
    setProjectCode(target?.projectCode ?? '');
    setProjectNumber(target?.projectNumber ?? '');
    setSortOrder(String(target?.sortOrder ?? 0));
    setActive(target?.active ?? true);
    setFormError('');
    setFieldErrors({});
  }, [open, target]);

  const mutation = useMutation({
    mutationFn: () => {
      const payload = {
        customerName: customerName.trim(),
        projectCode: projectCode.trim(),
        projectNumber: projectNumber.trim(),
        sortOrder: Number(sortOrder) || 0,
        active,
      };
      return isEdit && target ? configApi.updateProject(target.id, payload) : configApi.createProject(payload);
    },
    onSuccess: onSaved,
    onError: (error) => setFormError(getErrorMessage(error)),
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    const next: typeof fieldErrors = {};
    if (!customerName.trim()) next.customerName = t('请填写客户名称。');
    else if (customerName.trim().length > 100) next.customerName = t('客户名称不能超过 100 个字符。');
    if (!projectCode.trim()) next.projectCode = t('请填写项目代号。');
    else if (projectCode.trim().length > 64) next.projectCode = t('项目代号不能超过 64 个字符。');
    if (!projectNumber.trim()) next.projectNumber = t('请填写项目编号。');
    else if (projectNumber.trim().length > 64) next.projectNumber = t('项目编号不能超过 64 个字符。');
    const order = Number(sortOrder);
    if (!Number.isInteger(order) || order < 0 || order > 9999) {
      setFieldErrors(next);
      setFormError(t('排序需为 0-9999 的整数。'));
      return;
    }
    setFieldErrors(next);
    if (Object.keys(next).length > 0) return;
    mutation.mutate();
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!mutation.isPending) onClose();
      }}
      title={isEdit ? t('编辑项目') : t('新增项目')}
      description={
        isEdit
          ? t('项目代号与项目编号需全局唯一；停用后新任务不能再选择该项目，历史任务仍保留并显示项目信息。')
          : t('客户名称、项目代号、项目编号以项目为单位整体配置；保存后即可在创建任务时选择。')
      }
      size="md"
      busy={mutation.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            {t('取消')}
          </Button>
          <Button variant="primary" type="submit" form="project-form" loading={mutation.isPending}>
            {isEdit ? t('保存修改') : t('创建项目')}
          </Button>
        </>
      }
    >
      <form id="project-form" className="form-grid" onSubmit={handleSubmit} noValidate>
        {formError && (
          <div className="form-error span-2" role="alert">
            <AlertCircle size={16} aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}
        <Field label={t('客户名称')} required error={fieldErrors.customerName} className="span-2">
          <input
            className="input"
            data-autofocus="true"
            value={customerName}
            onChange={(event) => setCustomerName(event.target.value)}
            maxLength={100}
            placeholder={t('例如：北辰汽车')}
          />
        </Field>
        <Field label={t('项目代号')} required error={fieldErrors.projectCode}>
          <input
            className="input"
            value={projectCode}
            onChange={(event) => setProjectCode(event.target.value)}
            maxLength={64}
            placeholder={t('例如：BC-EPS')}
          />
        </Field>
        <Field label={t('项目编号')} required error={fieldErrors.projectNumber}>
          <input
            className="input"
            value={projectNumber}
            onChange={(event) => setProjectNumber(event.target.value)}
            maxLength={64}
            placeholder={t('例如：PRJ-2026-001')}
          />
        </Field>
        <Field label={t('排序')} hint={t('数字越小越靠前（0-9999）')}>
          <input
            className="input"
            type="number"
            min={0}
            max={9999}
            value={sortOrder}
            onChange={(event) => setSortOrder(event.target.value)}
          />
        </Field>
        <div className="field">
          <span className="field-label">{t('状态')}</span>
          <label className="checkbox-row">
            <input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} />
            <span>
              <span className="checkbox-title">{t('启用中')}</span>
              <span className="checkbox-hint">{t('停用后新任务不能再选择该项目。')}</span>
            </span>
          </label>
        </div>
      </form>
    </Modal>
  );
}


function ConfigBatchBar({
  search,
  onSearch,
  placeholder,
  selectedCount,
  totalCount,
  onSelectAll,
  onInvert,
  onClear,
  onEnable,
  onDisable,
  sortValue,
  onSortChange,
  onSort,
  pending,
}: {
  search: string;
  onSearch: (value: string) => void;
  placeholder: string;
  selectedCount: number;
  totalCount: number;
  onSelectAll: () => void;
  onInvert: () => void;
  onClear: () => void;
  onEnable: () => void;
  onDisable: () => void;
  sortValue: string;
  onSortChange: (value: string) => void;
  onSort: () => void;
  pending: boolean;
}) {
  const { t } = useI18n();
  const disabled = selectedCount === 0 || pending;
  return (
    <div className="batch-toolbar config-batch-toolbar" role="toolbar" aria-label={t('配置批量操作')}>
      <div className="batch-toolbar-left">
        <label className="filter-search config-search">
          <Search size={14} aria-hidden="true" />
          <input value={search} onChange={(event) => onSearch(event.target.value)} placeholder={placeholder} aria-label={placeholder} />
          {search && (
            <button type="button" className="config-search-clear" onClick={() => onSearch('')} aria-label={t('清空搜索')}>
              <X size={13} />
            </button>
          )}
        </label>
        <Button variant="secondary" size="sm" icon={<UsersRound size={14} />} onClick={onSelectAll} disabled={totalCount === 0 || pending}>
          {t('全选查询结果')}
        </Button>
        <Button variant="secondary" size="sm" onClick={onInvert} disabled={totalCount === 0 || pending}>
          {t('反选')}
        </Button>
        <Button variant="ghost" size="sm" onClick={onClear} disabled={selectedCount === 0 || pending}>
          {t('清空选择')}
        </Button>
        <span className="batch-selected-count">{t('已选 {selected} / {total}', { selected: selectedCount, total: totalCount })}</span>
      </div>
      <div className="batch-toolbar-right">
        <input
          className="input batch-sort-input"
          type="number"
          min={0}
          max={9999}
          value={sortValue}
          onChange={(event) => onSortChange(event.target.value)}
          placeholder={t('排序值')}
          aria-label={t('批量排序值')}
        />
        <Button variant="secondary" size="sm" onClick={onSort} disabled={disabled || sortValue.trim() === ''}>
          {t('批量设排序')}
        </Button>
        <Button variant="secondary" size="sm" onClick={onEnable} disabled={disabled}>
          {t('批量启用')}
        </Button>
        <Button variant="secondary" size="sm" onClick={onDisable} disabled={disabled}>
          {t('批量停用')}
        </Button>
      </div>
    </div>
  );
}
