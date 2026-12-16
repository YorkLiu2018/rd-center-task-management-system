import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Briefcase,
  Building2,
  Check,
  Edit3,
  Info,
  Layers,
  Mail,
  Plus,
  Save,
  ShieldCheck,
} from 'lucide-react';
import { getErrorMessage } from '../api/client';
import { configApi } from '../api/endpoints';
import type { DepartmentAdmin, ProjectAdmin, SectionAdmin } from '../api/types';
import { Modal } from '../components/Modal';
import { useToast } from '../components/Toast';
import { Button, EmptyState, ErrorPane, Field, LoadingPane, PageHeader } from '../components/ui';
import { roleLabel } from '../lib/taskFlow';
import { useI18n } from '../preferences/PreferencesContext';

type ConfigTab = 'departments' | 'sections' | 'projects' | 'contact' | 'roles';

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

export function SystemConfigPage() {
  const { t } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<ConfigTab>('departments');
  const [sectionDeptFilter, setSectionDeptFilter] = useState<number | ''>('');
  const [departmentForm, setDepartmentForm] = useState<DepartmentFormState>({ open: false, target: null });
  const [sectionForm, setSectionForm] = useState<SectionFormState>({ open: false, target: null });
  const [projectForm, setProjectForm] = useState<ProjectFormState>({ open: false, target: null });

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
  const settingsQuery = useQuery({
    queryKey: ['config', 'settings'],
    queryFn: () => configApi.settings(),
  });

  const departments = departmentsQuery.data ?? [];
  const sections = sectionsQuery.data ?? [];
  const projects = projectsQuery.data ?? [];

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
    { id: 'contact', label: t('联系信息'), icon: <Mail size={15} aria-hidden="true" /> },
    { id: 'roles', label: t('角色与口径说明'), icon: <ShieldCheck size={15} aria-hidden="true" /> },
  ];

  return (
    <div className="page config-page">
      <PageHeader
        title={t('系统配置')}
        description={t('统一维护部门、科室、角色说明与「联系我们」展示信息。所有成员归属、筛选下拉与报表选项均读取此处配置。')}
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
          {departmentsQuery.isLoading ? (
            <LoadingPane label={t('正在加载部门…')} />
          ) : departmentsQuery.isError ? (
            <ErrorPane message={getErrorMessage(departmentsQuery.error)} onRetry={() => void departmentsQuery.refetch()} />
          ) : departments.length === 0 ? (
            <EmptyState title={t('还没有部门')} description={t('新增第一个部门后即可继续配置科室。')} />
          ) : (
            <div className="table-scroll">
              <table className="data-table config-table">
                <thead>
                  <tr>
                    <th>{t('部门名称')}</th>
                    <th className="num">{t('排序')}</th>
                    <th className="num">{t('科室数')}</th>
                    <th className="num">{t('启用成员')}</th>
                    <th>{t('状态')}</th>
                    <th className="th-actions">{t('操作')}</th>
                  </tr>
                </thead>
                <tbody>
                  {departments.map((dept) => (
                    <tr key={dept.id} className={dept.active ? '' : 'row-inactive'}>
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
          {sectionsQuery.isLoading ? (
            <LoadingPane label={t('正在加载科室…')} />
          ) : sectionsQuery.isError ? (
            <ErrorPane message={getErrorMessage(sectionsQuery.error)} onRetry={() => void sectionsQuery.refetch()} />
          ) : sections.length === 0 ? (
            <EmptyState title={t('还没有科室')} description={t('新增第一个科室，并为其选择所属部门。')} />
          ) : (
            <div className="table-scroll">
              <table className="data-table config-table">
                <thead>
                  <tr>
                    <th>{t('科室名称')}</th>
                    <th>{t('所属部门')}</th>
                    <th className="num">{t('排序')}</th>
                    <th className="num">{t('启用成员')}</th>
                    <th>{t('状态')}</th>
                    <th className="th-actions">{t('操作')}</th>
                  </tr>
                </thead>
                <tbody>
                  {sections.map((section) => (
                    <tr key={section.id} className={section.active ? '' : 'row-inactive'}>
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
          {projectsQuery.isLoading ? (
            <LoadingPane label={t('正在加载项目…')} />
          ) : projectsQuery.isError ? (
            <ErrorPane message={getErrorMessage(projectsQuery.error)} onRetry={() => void projectsQuery.refetch()} />
          ) : projects.length === 0 ? (
            <EmptyState title={t('还没有项目')} description={t('新增第一个客户项目后，成员创建任务时即可选择对应项目。')} />
          ) : (
            <div className="table-scroll">
              <table className="data-table config-table">
                <thead>
                  <tr>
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
                  {projects.map((project) => (
                    <tr key={project.id} className={project.active ? '' : 'row-inactive'}>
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

      {tab === 'roles' && (
        <section className="panel config-panel" role="tabpanel" aria-label={t('角色与口径说明')}>
          <header className="panel-head">
            <div>
              <h2 className="panel-title">{t('角色与权限说明')}</h2>
              <p className="panel-sub">{t('系统采用最小角色模型，不提供细粒度权限配置；如需调整成员角色，请前往「成员管理」。')}</p>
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
                <dd>{t('Excel (.xlsx) 多工作表；PDF (.pdf) A4 横向报告；文件名 beichen-report-日期时间')}</dd>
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
