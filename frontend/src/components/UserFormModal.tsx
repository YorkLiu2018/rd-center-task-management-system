import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle } from 'lucide-react';
import { getErrorMessage } from '../api/client';
import { departmentsApi, usersApi } from '../api/endpoints';
import type { Department, Role, User, UserOption } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { invalidateUsers } from '../lib/invalidation';
import { activeRoles, useRoles } from '../lib/roles';
import { roleLabel } from '../lib/taskFlow';
import { useI18n } from '../preferences/PreferencesContext';
import { Modal } from './Modal';
import { useToast } from './Toast';
import { Button, Field } from './ui';
import { UserPicker } from './UserPicker';

interface UserFormModalProps {
  open: boolean;
  target: User | null;
  departments: Department[];
  onClose: () => void;
}

type Errors = Partial<Record<'username' | 'name' | 'departmentId' | 'sectionId' | 'role' | 'password', string>>;

const USERNAME_PATTERN = /^[A-Za-z0-9_.-]{3,32}$/;

export function UserFormModal({ open, target, departments, onClose }: UserFormModalProps) {
  const { user: currentUser } = useAuth();
  const { t } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const isEdit = Boolean(target);
  const isSelf = Boolean(target && currentUser && target.id === currentUser.id);

  const [username, setUsername] = useState('');
  const [name, setName] = useState('');
  const [departmentId, setDepartmentId] = useState<number>(0);
  const [sectionId, setSectionId] = useState<number>(0);
  const [role, setRole] = useState<Role>('member');
  const [password, setPassword] = useState('');
  const [active, setActive] = useState(true);
  const [directLeader, setDirectLeader] = useState<UserOption | null>(null);
  const [indirectLeader, setIndirectLeader] = useState<UserOption | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState('');

  const sectionsQuery = useQuery({
    queryKey: ['departments', departmentId, 'sections'],
    queryFn: () => departmentsApi.sections(departmentId || undefined),
    enabled: open && departmentId > 0,
    staleTime: 60_000,
  });
  const sections = sectionsQuery.data ?? [];

  const rolesQuery = useRoles();
  const allRoles = rolesQuery.data ?? [];
  const rolesRef = useRef(allRoles);
  rolesRef.current = allRoles;
  const activeRoleOptions = activeRoles(allRoles);
  const roleOptions =
    target?.role && !activeRoleOptions.some((item) => item.code === target.role)
      ? [...activeRoleOptions, ...allRoles.filter((item) => item.code === target.role)]
      : activeRoleOptions.length > 0
        ? activeRoleOptions
        : allRoles;

  useEffect(() => {
    if (!open) return;
    setUsername(target?.username ?? '');
    setName(target?.name ?? '');
    setDepartmentId(target?.departmentId ?? departments[0]?.id ?? 0);
    setSectionId(target?.sectionId ?? 0);
    setRole(
      target?.role ??
        rolesRef.current.find((item) => item.code === 'member' && item.active)?.code ??
        rolesRef.current.find((item) => item.active)?.code ??
        'member',
    );
    setPassword('');
    setActive(target?.active ?? true);
    setDirectLeader(
      target?.directLeaderId
        ? {
            id: target.directLeaderId,
            username: '',
            name: target.directLeaderName ?? `#${target.directLeaderId}`,
            departmentId: 0,
            departmentName: '',
            sectionId: null,
            sectionName: null,
          }
        : null,
    );
    setIndirectLeader(
      target?.indirectLeaderId
        ? {
            id: target.indirectLeaderId,
            username: '',
            name: target.indirectLeaderName ?? `#${target.indirectLeaderId}`,
            departmentId: 0,
            departmentName: '',
            sectionId: null,
            sectionName: null,
          }
        : null,
    );
    setErrors({});
    setFormError('');
  }, [open, target, departments]);

  useEffect(() => {
    if (!open || sectionsQuery.isLoading || !sectionsQuery.data) return;
    setSectionId((current) => {
      if (current && sections.some((section) => section.id === current)) return current;
      return sections[0]?.id ?? 0;
    });
  }, [open, sectionsQuery.isLoading, sectionsQuery.data, sections]);

  const mutation = useMutation({
    mutationFn: async () => {
      if (isEdit && target) {
        return usersApi.update(target.id, {
          name: name.trim(),
          departmentId,
          sectionId,
          role,
          active,
          password: null,
          directLeaderId: directLeader?.id ?? null,
          indirectLeaderId: indirectLeader?.id ?? null,
        });
      }
      return usersApi.create({
        username: username.trim(),
        name: name.trim(),
        departmentId,
        sectionId,
        role,
        password,
        active,
        directLeaderId: directLeader?.id ?? null,
        indirectLeaderId: indirectLeader?.id ?? null,
      });
    },
    onSuccess: () => {
      toast.success(isEdit ? t('成员信息已保存') : t('成员账号已创建'));
      invalidateUsers(queryClient);
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['board'] });
      queryClient.invalidateQueries({ queryKey: ['work-logs'] });
      onClose();
    },
    onError: (error) => setFormError(getErrorMessage(error)),
  });

  const validate = (): boolean => {
    const next: Errors = {};
    if (!isEdit) {
      const trimmed = username.trim();
      if (!trimmed) next.username = t('请填写用户名。');
      else if (!USERNAME_PATTERN.test(trimmed)) next.username = t('用户名需为 3-32 位字母、数字、下划线、点或短横线。');
    }
    const trimmedName = name.trim();
    if (!trimmedName) next.name = t('请填写姓名。');
    else if (trimmedName.length > 64) next.name = t('姓名不能超过 64 个字符。');
    if (!departmentId) next.departmentId = t('请选择所属部门。');
    if (!sectionId) next.sectionId = t('请选择所属科室。');
    if (!role || !roleOptions.some((item) => item.code === role)) next.role = t('请选择角色。');
    if (isEdit && target && (directLeader?.id === target.id || indirectLeader?.id === target.id)) {
      next.role = t('直接领导或间接领导不能是成员本人。');
    }

    if (!isEdit && !password) next.password = t('请设置初始密码。');
    if (password && (password.length < 8 || password.length > 72)) next.password = t('密码长度需为 8-72 位。');

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    if (!validate()) return;
    mutation.mutate();
  };

  const handleDepartmentChange = (nextDept: number) => {
    setDepartmentId(nextDept);
    setSectionId(0);
  };

  const formId = 'user-form';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? t('编辑成员') : t('新增成员')}
      description={
        isEdit
          ? t('可调整部门、科室、角色、直接领导、间接领导与启用状态；成员调部门或科室后，其任务、工时与看板归属会同步更新。修改或复位密码请在成员管理列表中使用「密码」操作。')
          : t('创建后成员可直接用用户名和密码登录；请妥善分发初始密码。科室可在「系统配置」中维护。')
      }
      size="md"
      busy={mutation.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            {t('取消')}
          </Button>
          <Button variant="primary" type="submit" form={formId} loading={mutation.isPending}>
            {isEdit ? t('保存修改') : t('创建成员')}
          </Button>
        </>
      }
    >
      <form id={formId} className="form-grid" onSubmit={handleSubmit} noValidate>
        {formError && (
          <div className="form-error span-2" role="alert">
            <AlertCircle size={16} aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}

        <Field
          label={t('用户名')}
          required={!isEdit}
          error={errors.username}
          hint={isEdit ? t('用户名创建后不可修改。') : t('3-32 位字母、数字、下划线、点或短横线')}
        >
          <input
            className="input"
            data-autofocus={!isEdit ? 'true' : undefined}
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            disabled={isEdit}
            autoComplete="off"
            placeholder={t('例如：zhangsan')}
            maxLength={32}
          />
        </Field>

        <Field label={t('姓名')} required error={errors.name}>
          <input
            className="input"
            data-autofocus={isEdit ? 'true' : undefined}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={t('例如：张三')}
            maxLength={64}
          />
        </Field>

        <Field label={t('所属部门')} required error={errors.departmentId}>
          <select
            className="select"
            value={departmentId}
            onChange={(event) => handleDepartmentChange(Number(event.target.value))}
          >
            <option value={0} disabled>
              {t('请选择部门')}
            </option>
            {departments.map((dept) => (
              <option key={dept.id} value={dept.id}>
                {dept.name}
              </option>
            ))}
          </select>
        </Field>

        <Field
          label={t('所属科室')}
          required
          error={errors.sectionId}
          hint={sectionsQuery.isLoading ? t('正在加载科室…') : t('科室列表在「系统配置」中维护。')}
        >
          <select
            className="select"
            value={sectionId}
            disabled={!departmentId || sectionsQuery.isLoading}
            onChange={(event) => setSectionId(Number(event.target.value))}
          >
            <option value={0} disabled>
              {sectionsQuery.isLoading ? t('正在加载科室…') : t('请选择科室')}
            </option>
            {sections.map((section) => (
              <option key={section.id} value={section.id}>
                {section.name}
              </option>
            ))}
          </select>
        </Field>

        <Field
          label={t('角色')}
          required
          error={errors.role}
          hint={t('角色选项在「系统配置 → 角色管理」中维护；权限按角色绑定的权限级别生效：管理员全部权限，部门经理管理本部门任务，成员管理自己的任务与工时。')}
        >
          <select className="select" value={role} onChange={(event) => setRole(event.target.value as Role)}>
            {roleOptions.map((item) => (
              <option key={item.code} value={item.code}>
                {roleLabel(item.code, item.name)}
                {item.active ? '' : `（${t('已停用')}）`}
              </option>
            ))}
          </select>
        </Field>

        <div className="field leader-field">
          <span className="field-label">{t('直接领导（N+1）')}</span>
          <UserPicker
            value={directLeader}
            onChange={setDirectLeader}
            placeholder={t('输入姓名/账号搜索直接领导（可选）')}
            ariaLabel={t('直接领导 N+1')}
            allowClear
          />
          <span className="field-hint">{t('直接领导可在敏捷看板查看该成员的会议纪要与待办进展。')}</span>
        </div>

        <div className="field leader-field">
          <span className="field-label">{t('间接领导（N+2）')}</span>
          <UserPicker
            value={indirectLeader}
            onChange={setIndirectLeader}
            placeholder={t('输入姓名/账号搜索间接领导（可选）')}
            ariaLabel={t('间接领导 N+2')}
            allowClear
          />
          <span className="field-hint">{t('间接领导可在敏捷看板查看该成员的会议纪要与待办进展。')}</span>
        </div>

        {!isEdit && (
          <Field
            label={t('初始密码')}
            required
            error={errors.password}
            hint={t('8-72 位，请通过安全渠道告知成员。')}
          >
            <input
              className="input"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              placeholder={t('至少 8 位')}
              maxLength={72}
            />
          </Field>
        )}

        {isEdit && (
          <div className="field">
            <span className="field-label">{t('账号状态')}</span>
            <label className={`checkbox-row ${isSelf ? 'is-disabled' : ''}`}>
              <input
                type="checkbox"
                checked={active}
                disabled={isSelf}
                onChange={(event) => setActive(event.target.checked)}
              />
              <span>
                <span className="checkbox-title">{t('账号启用')}</span>
                <span className="checkbox-hint">
                  {isSelf
                    ? t('不能停用当前登录的管理员账号。')
                    : t('停用后成员无法登录，已签发的令牌立即失效；历史任务与工时保留。')}
                </span>
              </span>
            </label>
          </div>
        )}

        {!isEdit && (
          <div className="field">
            <span className="field-label">{t('账号状态')}</span>
            <label className="checkbox-row">
              <input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} />
              <span>
                <span className="checkbox-title">{t('创建后立即启用')}</span>
                <span className="checkbox-hint">{t('取消勾选可先创建账号，之后再启用。')}</span>
              </span>
            </label>
          </div>
        )}
      </form>
    </Modal>
  );
}
