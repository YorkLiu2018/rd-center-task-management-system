import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Edit3, Layers, List, Plus, Search, Tag, Tags, Trash2 } from 'lucide-react';
import { getErrorMessage } from '../api/client';
import { configApi } from '../api/endpoints';
import type {
  LessonDomainAdmin,
  LessonSubcategoryAdmin,
  LessonTagAdmin,
  LessonTypeAdmin,
  SaveLessonConfigPayload,
  SaveLessonSubcategoryPayload,
} from '../api/types';
import { useI18n } from '../preferences/PreferencesContext';
import { ConfirmDialog } from './ConfirmDialog';
import { Modal } from './Modal';
import { useToast } from './Toast';
import { Button, EmptyState, ErrorPane, Field, LoadingPane } from './ui';

type LessonConfigKind = 'domain' | 'subcategory' | 'type' | 'tag';
type LessonConfigTarget = LessonTypeAdmin | LessonDomainAdmin | LessonSubcategoryAdmin | LessonTagAdmin;

interface ConfigFormState {
  open: boolean;
  kind: LessonConfigKind;
  target: LessonConfigTarget | null;
}

interface DeleteState {
  kind: LessonConfigKind;
  target: LessonConfigTarget;
}

/**
 * 系统配置 → 经验教训配置：维护上传经验教训材料时的内容分类、一级模块领域、二级分类与常用标签选项。
 * 停用后的选项不再出现在上传 / 编辑材料的下拉列表中，历史材料仍保留原名称。
 */
export function LessonsConfigPanel() {
  const { t } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [kind, setKind] = useState<LessonConfigKind>('domain');
  const [search, setSearch] = useState('');
  const [domainFilter, setDomainFilter] = useState<number | ''>('');
  const [formState, setFormState] = useState<ConfigFormState>({ open: false, kind: 'domain', target: null });
  const [deleteState, setDeleteState] = useState<DeleteState | null>(null);
  const [deleteError, setDeleteError] = useState('');

  const typesQuery = useQuery({
    queryKey: ['config', 'lesson-types'],
    queryFn: () => configApi.lessonTypes(),
  });
  const domainsQuery = useQuery({
    queryKey: ['config', 'lesson-domains'],
    queryFn: () => configApi.lessonDomains(),
  });
  const subcategoriesQuery = useQuery({
    queryKey: ['config', 'lesson-subcategories', domainFilter || 'all'],
    queryFn: () => configApi.lessonSubcategories(domainFilter || undefined),
  });
  const tagsQuery = useQuery({
    queryKey: ['config', 'lesson-tags'],
    queryFn: () => configApi.lessonTags(),
  });

  const types = typesQuery.data ?? [];
  const domains = domainsQuery.data ?? [];
  const subcategories = subcategoriesQuery.data ?? [];
  const tags = tagsQuery.data ?? [];

  const term = search.trim().toLowerCase();
  const filteredDomains = useMemo(
    () => (term ? domains.filter((item) => item.name.toLowerCase().includes(term)) : domains),
    [domains, term],
  );
  const filteredSubcategories = useMemo(
    () =>
      term
        ? subcategories.filter(
            (item) => item.name.toLowerCase().includes(term) || item.domainName.toLowerCase().includes(term),
          )
        : subcategories,
    [subcategories, term],
  );
  const filteredTypes = useMemo(
    () =>
      term
        ? types.filter((item) => item.name.toLowerCase().includes(term) || item.code.toLowerCase().includes(term))
        : types,
    [types, term],
  );
  const filteredTags = useMemo(
    () => (term ? tags.filter((item) => item.name.toLowerCase().includes(term)) : tags),
    [tags, term],
  );

  useEffect(() => {
    setSearch('');
  }, [kind]);

  const refreshLessonsConfig = () => {
    queryClient.invalidateQueries({ queryKey: ['config', 'lesson-types'] });
    queryClient.invalidateQueries({ queryKey: ['config', 'lesson-domains'] });
    queryClient.invalidateQueries({ queryKey: ['config', 'lesson-subcategories'] });
    queryClient.invalidateQueries({ queryKey: ['config', 'lesson-tags'] });
    queryClient.invalidateQueries({ queryKey: ['lessons'] });
  };

  const deleteSuccessMessage = (targetKind: LessonConfigKind): string => {
    if (targetKind === 'type') return t('内容分类已删除');
    if (targetKind === 'domain') return t('一级模块领域已删除');
    if (targetKind === 'subcategory') return t('二级分类已删除');
    return t('标签选项已删除');
  };

  const deleteMutation = useMutation({
    mutationFn: (vars: DeleteState) => {
      if (vars.kind === 'type') return configApi.deleteLessonType(vars.target.id);
      if (vars.kind === 'domain') return configApi.deleteLessonDomain(vars.target.id);
      if (vars.kind === 'subcategory') return configApi.deleteLessonSubcategory(vars.target.id);
      return configApi.deleteLessonTag(vars.target.id);
    },
    onSuccess: (_data, vars) => {
      toast.success(deleteSuccessMessage(vars.kind));
      setDeleteState(null);
      setDeleteError('');
      refreshLessonsConfig();
    },
    onError: (error) => setDeleteError(getErrorMessage(error)),
  });

  const kindTitle =
    kind === 'domain'
      ? t('一级模块领域')
      : kind === 'subcategory'
        ? t('二级分类')
        : kind === 'type'
          ? t('内容分类')
          : t('标签选项');

  const kindDescription =
    kind === 'domain'
      ? t('一级模块领域是上传材料时必须选择的大类（如 MCU复杂驱动、AUTOSAR开发、项目管理、质量管理等），其下可继续配置二级分类。')
      : kind === 'subcategory'
        ? t('二级分类隶属于一级模块领域（如传感器、执行器、电源、Bootloader 等）；上传材料时先选择一级模块领域，再选择对应的二级分类。')
        : kind === 'type'
          ? t('内容分类用于区分材料性质：内置「知识分享」与「经验教训」可改名、排序或停用，但不能删除，系统会至少保留一个启用分类。')
          : t('常用标签选项会出现在上传 / 编辑材料的标签选择区，用户也可以自行输入个性标签；每份材料最多 10 个标签，单个标签不超过 24 个字符。');

  const addLabel =
    kind === 'domain'
      ? t('新增一级模块领域')
      : kind === 'subcategory'
        ? t('新增二级分类')
        : kind === 'type'
          ? t('新增内容分类')
          : t('新增标签选项');

  const searchPlaceholder =
    kind === 'domain'
      ? t('搜索一级模块领域名称')
      : kind === 'subcategory'
        ? t('搜索二级分类名称或所属领域')
        : kind === 'type'
          ? t('搜索内容分类名称或编码')
          : t('搜索标签名称');

  const emptyTitle =
    kind === 'domain'
      ? t('没有符合条件的一级模块领域')
      : kind === 'subcategory'
        ? t('没有符合条件的二级分类')
        : kind === 'type'
          ? t('没有符合条件的内容分类')
          : t('没有符合条件的标签选项');

  const activeQuery = kind === 'domain' ? domainsQuery : kind === 'subcategory' ? subcategoriesQuery : kind === 'type' ? typesQuery : tagsQuery;
  const filteredCount =
    kind === 'domain'
      ? filteredDomains.length
      : kind === 'subcategory'
        ? filteredSubcategories.length
        : kind === 'type'
          ? filteredTypes.length
          : filteredTags.length;

  const openCreate = () => setFormState({ open: true, kind, target: null });
  const openEdit = (target: LessonConfigTarget) => setFormState({ open: true, kind, target });
  const askDelete = (target: LessonConfigTarget) => {
    setDeleteError('');
    setDeleteState({ kind, target });
  };

  const deleteTitle =
    deleteState?.kind === 'type'
      ? t('删除内容分类')
      : deleteState?.kind === 'domain'
        ? t('删除一级模块领域')
        : deleteState?.kind === 'subcategory'
          ? t('删除二级分类')
          : t('删除标签选项');

  const deleteDescription = deleteState
    ? deleteState.kind === 'type'
      ? t('确认删除内容分类「{name}」？内置分类与已被材料引用的分类不能删除。', { name: deleteState.target.name })
      : deleteState.kind === 'domain'
        ? t('确认删除一级模块领域「{name}」？仍有二级分类或已被材料引用的领域不能删除。', { name: deleteState.target.name })
        : deleteState.kind === 'subcategory'
          ? t('确认删除二级分类「{name}」？已被材料引用的二级分类不能删除。', { name: deleteState.target.name })
          : t('确认删除标签选项「{name}」？已被材料使用的标签不能删除。', { name: deleteState.target.name })
    : undefined;

  return (
    <section className="panel config-panel lessons-config-panel" role="tabpanel" aria-label={t('经验教训配置')}>
      <header className="panel-head">
        <div>
          <h2 className="panel-title">{t('经验教训配置')}</h2>
          <p className="panel-sub">
            {t('配置「经验教训」板块上传材料时可选择的内容分类、一级模块领域、二级分类与常用标签；停用的选项不再出现在上传与编辑材料的下拉列表中，历史材料仍保留原名称。')}
          </p>
        </div>
        <Button variant="primary" icon={<Plus size={15} />} onClick={openCreate}>
          {addLabel}
        </Button>
      </header>

      <div className="segmented segmented-sm lessons-config-switch" role="tablist" aria-label={t('经验教训配置分类')}>
        <button
          type="button"
          role="tab"
          aria-selected={kind === 'domain'}
          className={`segmented-btn ${kind === 'domain' ? 'is-active' : ''}`}
          onClick={() => setKind('domain')}
        >
          <Layers size={14} aria-hidden="true" />
          {t('一级模块领域')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={kind === 'subcategory'}
          className={`segmented-btn ${kind === 'subcategory' ? 'is-active' : ''}`}
          onClick={() => setKind('subcategory')}
        >
          <List size={14} aria-hidden="true" />
          {t('二级分类')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={kind === 'type'}
          className={`segmented-btn ${kind === 'type' ? 'is-active' : ''}`}
          onClick={() => setKind('type')}
        >
          <Tags size={14} aria-hidden="true" />
          {t('内容分类')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={kind === 'tag'}
          className={`segmented-btn ${kind === 'tag' ? 'is-active' : ''}`}
          onClick={() => setKind('tag')}
        >
          <Tag size={14} aria-hidden="true" />
          {t('标签选项')}
        </button>
      </div>

      <p className="lessons-config-hint">{kindDescription}</p>

      <div className="lessons-config-toolbar">
        <label className="filter-search lessons-config-search">
          <Search size={15} aria-hidden="true" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
          />
        </label>
        {kind === 'subcategory' && (
          <select
            className="select filter-select"
            value={domainFilter}
            onChange={(event) => setDomainFilter(event.target.value ? Number(event.target.value) : '')}
            aria-label={t('按一级领域筛选二级分类')}
          >
            <option value="">{t('全部一级领域')}</option>
            {domains.map((domain) => (
              <option key={domain.id} value={domain.id}>
                {domain.name}
              </option>
            ))}
          </select>
        )}
        <span className="filter-count">{t('共 {count} 项', { count: filteredCount })}</span>
        <span className="lessons-config-kind-label">{kindTitle}</span>
      </div>

      {activeQuery.isLoading ? (
        <LoadingPane label={t('正在加载经验教训配置…')} />
      ) : activeQuery.isError ? (
        <ErrorPane message={getErrorMessage(activeQuery.error)} onRetry={() => void activeQuery.refetch()} />
      ) : kind === 'domain' ? (
        filteredDomains.length === 0 ? (
          <EmptyState title={emptyTitle} description={t('换一个关键词试试。')} />
        ) : (
          <div className="table-scroll">
            <table className="data-table config-table lessons-config-table" aria-label={t('一级模块领域列表')}>
              <thead>
                <tr>
                  <th className="num">{t('排序')}</th>
                  <th>{t('一级模块领域')}</th>
                  <th className="num">{t('二级分类数')}</th>
                  <th className="num">{t('引用材料数')}</th>
                  <th>{t('状态')}</th>
                  <th className="th-actions">{t('操作')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredDomains.map((domain) => {
                  const blockedReason =
                    domain.subcategoryCount > 0
                      ? t('该领域下仍有二级分类，需先删除或调整二级分类')
                      : domain.materialCount > 0
                        ? t('已被经验教训材料引用，不能删除，可停用')
                        : '';
                  return (
                    <tr key={domain.id} data-domain-id={domain.id} className={domain.active ? '' : 'row-inactive'}>
                      <td className="num">{domain.sortOrder}</td>
                      <td>
                        <span className="config-name">{domain.name}</span>
                      </td>
                      <td className="num">{domain.subcategoryCount}</td>
                      <td className="num">{domain.materialCount}</td>
                      <td>
                        {domain.active ? (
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
                            title={t('编辑一级模块领域')}
                            aria-label={t('编辑一级模块领域 {name}', { name: domain.name })}
                            onClick={() => openEdit(domain)}
                          >
                            <Edit3 size={15} />
                          </button>
                          <button
                            type="button"
                            className="row-action row-action-danger"
                            title={blockedReason || t('删除一级模块领域')}
                            aria-label={t('删除一级模块领域 {name}', { name: domain.name })}
                            disabled={blockedReason !== '' || deleteMutation.isPending}
                            onClick={() => askDelete(domain)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      ) : kind === 'subcategory' ? (
        filteredSubcategories.length === 0 ? (
          <EmptyState title={emptyTitle} description={t('换一个关键词试试。')} />
        ) : (
          <div className="table-scroll">
            <table className="data-table config-table lessons-config-table" aria-label={t('二级分类列表')}>
              <thead>
                <tr>
                  <th>{t('所属一级领域')}</th>
                  <th>{t('二级分类')}</th>
                  <th className="num">{t('排序')}</th>
                  <th className="num">{t('引用材料数')}</th>
                  <th>{t('状态')}</th>
                  <th className="th-actions">{t('操作')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredSubcategories.map((subcategory) => {
                  const blockedReason =
                    subcategory.materialCount > 0 ? t('已被经验教训材料引用，不能删除，可停用') : '';
                  return (
                    <tr
                      key={subcategory.id}
                      data-subcategory-id={subcategory.id}
                      className={subcategory.active ? '' : 'row-inactive'}
                    >
                      <td>{subcategory.domainName}</td>
                      <td>
                        <span className="config-name">{subcategory.name}</span>
                      </td>
                      <td className="num">{subcategory.sortOrder}</td>
                      <td className="num">{subcategory.materialCount}</td>
                      <td>
                        {subcategory.active ? (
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
                            title={t('编辑二级分类')}
                            aria-label={t('编辑二级分类 {name}', { name: subcategory.name })}
                            onClick={() => openEdit(subcategory)}
                          >
                            <Edit3 size={15} />
                          </button>
                          <button
                            type="button"
                            className="row-action row-action-danger"
                            title={blockedReason || t('删除二级分类')}
                            aria-label={t('删除二级分类 {name}', { name: subcategory.name })}
                            disabled={blockedReason !== '' || deleteMutation.isPending}
                            onClick={() => askDelete(subcategory)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      ) : kind === 'type' ? (
        filteredTypes.length === 0 ? (
          <EmptyState title={emptyTitle} description={t('换一个关键词试试。')} />
        ) : (
          <div className="table-scroll">
            <table className="data-table config-table lessons-config-table" aria-label={t('内容分类列表')}>
              <thead>
                <tr>
                  <th className="num">{t('排序')}</th>
                  <th>{t('内容分类')}</th>
                  <th className="num">{t('引用材料数')}</th>
                  <th>{t('状态')}</th>
                  <th className="th-actions">{t('操作')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredTypes.map((type) => {
                  const blockedReason =
                    type.isSystem
                      ? t('系统内置分类不能删除，可修改名称、排序或停用')
                      : type.materialCount > 0
                        ? t('已被经验教训材料引用，不能删除，可停用')
                        : '';
                  return (
                    <tr key={type.id} data-type-id={type.id} className={type.active ? '' : 'row-inactive'}>
                      <td className="num">{type.sortOrder}</td>
                      <td>
                        <span className="config-name">{type.name}</span>
                        {type.isSystem && <span className="config-system-tag">{t('系统内置')}</span>}
                        <span className="config-role-code">{type.code}</span>
                      </td>
                      <td className="num">{type.materialCount}</td>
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
                        <div className="row-actions">
                          <button
                            type="button"
                            className="row-action"
                            title={t('编辑内容分类')}
                            aria-label={t('编辑内容分类 {name}', { name: type.name })}
                            onClick={() => openEdit(type)}
                          >
                            <Edit3 size={15} />
                          </button>
                          {!type.isSystem && (
                            <button
                              type="button"
                              className="row-action row-action-danger"
                              title={blockedReason || t('删除内容分类')}
                              aria-label={t('删除内容分类 {name}', { name: type.name })}
                              disabled={blockedReason !== '' || deleteMutation.isPending}
                              onClick={() => askDelete(type)}
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      ) : filteredTags.length === 0 ? (
        <EmptyState title={emptyTitle} description={t('换一个关键词试试。')} />
      ) : (
        <div className="table-scroll">
          <table className="data-table config-table lessons-config-table" aria-label={t('标签选项列表')}>
            <thead>
              <tr>
                <th className="num">{t('排序')}</th>
                <th>{t('标签名称')}</th>
                <th className="num">{t('引用材料数')}</th>
                <th>{t('状态')}</th>
                <th className="th-actions">{t('操作')}</th>
              </tr>
            </thead>
            <tbody>
              {filteredTags.map((tag) => {
                const blockedReason =
                  tag.materialCount > 0 ? t('已被经验教训材料使用，不能删除，可停用') : '';
                return (
                  <tr key={tag.id} data-tag-id={tag.id} className={tag.active ? '' : 'row-inactive'}>
                    <td className="num">{tag.sortOrder}</td>
                    <td>
                      <span className="config-name">{tag.name}</span>
                    </td>
                    <td className="num">{tag.materialCount}</td>
                    <td>
                      {tag.active ? (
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
                          title={t('编辑标签选项')}
                          aria-label={t('编辑标签选项 {name}', { name: tag.name })}
                          onClick={() => openEdit(tag)}
                        >
                          <Edit3 size={15} />
                        </button>
                        <button
                          type="button"
                          className="row-action row-action-danger"
                          title={blockedReason || t('删除标签选项')}
                          aria-label={t('删除标签选项 {name}', { name: tag.name })}
                          disabled={blockedReason !== '' || deleteMutation.isPending}
                          onClick={() => askDelete(tag)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <LessonConfigFormModal
        open={formState.open}
        kind={formState.kind}
        target={formState.target}
        domains={domains}
        onClose={() => setFormState({ open: false, kind: formState.kind, target: null })}
        onSaved={(savedKind, isEdit) => {
          refreshLessonsConfig();
          toast.success(
            savedKind === 'type'
              ? isEdit
                ? t('内容分类已更新')
                : t('内容分类已创建')
              : savedKind === 'domain'
                ? isEdit
                  ? t('一级模块领域已更新')
                  : t('一级模块领域已创建')
                : savedKind === 'subcategory'
                  ? isEdit
                    ? t('二级分类已更新')
                    : t('二级分类已创建')
                  : isEdit
                    ? t('标签选项已更新')
                    : t('标签选项已创建'),
          );
          setFormState({ open: false, kind: formState.kind, target: null });
        }}
      />

      <ConfirmDialog
        open={deleteState !== null}
        title={deleteTitle}
        description={deleteDescription}
        confirmLabel={t('确认删除')}
        danger
        pending={deleteMutation.isPending}
        onCancel={() => {
          if (!deleteMutation.isPending) {
            setDeleteState(null);
            setDeleteError('');
          }
        }}
        onConfirm={() => {
          if (deleteState) deleteMutation.mutate(deleteState);
        }}
      >
        {deleteError && (
          <p className="confirm-error" role="alert">
            {deleteError}
          </p>
        )}
      </ConfirmDialog>
    </section>
  );
}

function LessonConfigFormModal({
  open,
  kind,
  target,
  domains,
  onClose,
  onSaved,
}: {
  open: boolean;
  kind: LessonConfigKind;
  target: LessonConfigTarget | null;
  domains: LessonDomainAdmin[];
  onClose: () => void;
  onSaved: (kind: LessonConfigKind, isEdit: boolean) => void;
}) {
  const { t } = useI18n();
  const isEdit = Boolean(target);
  const [name, setName] = useState('');
  const [domainId, setDomainId] = useState<number | ''>('');
  const [sortOrder, setSortOrder] = useState('0');
  const [active, setActive] = useState(true);
  const [nameError, setNameError] = useState('');
  const [domainError, setDomainError] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!open) return;
    setName(target?.name ?? '');
    if (kind === 'subcategory') {
      if (target && 'domainId' in target) setDomainId(target.domainId);
      else setDomainId(domains[0]?.id ?? '');
    } else {
      setDomainId('');
    }
    setSortOrder(String(target?.sortOrder ?? 0));
    setActive(target?.active ?? true);
    setNameError('');
    setDomainError('');
    setFormError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, target, kind]);

  const maxNameLength = kind === 'tag' ? 40 : 64;
  const subcategoryLockedDomain =
    isEdit && kind === 'subcategory' && target !== null && 'domainId' in target && target.materialCount > 0;

  const title = isEdit
    ? kind === 'type'
      ? t('编辑内容分类')
      : kind === 'domain'
        ? t('编辑一级模块领域')
        : kind === 'subcategory'
          ? t('编辑二级分类')
          : t('编辑标签选项')
    : kind === 'type'
      ? t('新增内容分类')
      : kind === 'domain'
        ? t('新增一级模块领域')
        : kind === 'subcategory'
          ? t('新增二级分类')
          : t('新增标签选项');

  const description = isEdit
    ? kind === 'type'
      ? t('修改名称后历史经验教训材料会同步显示新名称；停用后上传与编辑材料时不再出现在内容分类下拉选项中。')
      : kind === 'domain'
        ? t('停用后上传与编辑材料时不再出现在一级模块领域下拉选项中；该领域下仍有二级分类时需先调整二级分类。')
        : kind === 'subcategory'
          ? t('修改所属一级领域或名称后立即生效；已被材料引用的二级分类不能更换所属一级领域，可调整名称、排序或启用状态。')
          : t('已被材料使用的标签不能改名，可调整排序或启用状态；停用后不再出现在上传材料时可点选的常用标签中。')
    : kind === 'type'
      ? t('新增的内容分类启用后会出现在上传 / 编辑经验教训材料的「内容分类」下拉选项中。')
      : kind === 'domain'
        ? t('新增的一级模块领域启用后会出现在上传 / 编辑经验教训材料的一级模块领域下拉选项中，可继续为其配置二级分类。')
        : kind === 'subcategory'
          ? t('二级分类隶属于所选一级模块领域；上传材料时先选择一级模块领域，再选择对应的二级分类。')
          : t('新增的标签选项启用后会出现在上传 / 编辑经验教训材料时可点选的常用标签中。');

  const nameLabel =
    kind === 'type'
      ? t('内容分类名称')
      : kind === 'domain'
        ? t('一级模块领域名称')
        : kind === 'subcategory'
          ? t('二级分类名称')
          : t('标签名称');

  const namePlaceholder =
    kind === 'type'
      ? t('例如：最佳实践')
      : kind === 'domain'
        ? t('例如：硬件设计')
        : kind === 'subcategory'
          ? t('例如：模数转换')
          : t('例如：EMC');

  const emptyNameError =
    kind === 'type'
      ? t('请填写内容分类名称。')
      : kind === 'domain'
        ? t('请填写一级模块领域名称。')
        : kind === 'subcategory'
          ? t('请填写二级分类名称。')
          : t('请填写标签名称。');

  const tooLongNameError =
    kind === 'type'
      ? t('内容分类名称不能超过 64 个字符。')
      : kind === 'domain'
        ? t('一级模块领域名称不能超过 64 个字符。')
        : kind === 'subcategory'
          ? t('二级分类名称不能超过 64 个字符。')
          : t('标签名称不能超过 40 个字符。');

  const statusHint =
    kind === 'type'
      ? t('停用后上传与编辑材料不能再选择该内容分类。')
      : kind === 'domain'
        ? t('停用后上传与编辑材料不能再选择该一级模块领域。')
        : kind === 'subcategory'
          ? t('停用后上传与编辑材料不能再选择该二级分类。')
          : t('停用后不再出现在常用标签选项中；已贴在材料上的标签仍会保留展示。');

  const submitLabel = isEdit
    ? t('保存修改')
    : kind === 'type'
      ? t('创建内容分类')
      : kind === 'domain'
        ? t('创建一级模块领域')
        : kind === 'subcategory'
          ? t('创建二级分类')
          : t('创建标签选项');

  const mutation = useMutation({
    mutationFn: () => {
      const order = Number(sortOrder);
      if (kind === 'type') {
        const payload: SaveLessonConfigPayload = { name: name.trim(), sortOrder: order, active };
        return isEdit && target ? configApi.updateLessonType(target.id, payload) : configApi.createLessonType(payload);
      }
      if (kind === 'domain') {
        const payload: SaveLessonConfigPayload = { name: name.trim(), sortOrder: order, active };
        return isEdit && target
          ? configApi.updateLessonDomain(target.id, payload)
          : configApi.createLessonDomain(payload);
      }
      if (kind === 'subcategory') {
        const payload: SaveLessonSubcategoryPayload = {
          domainId: Number(domainId),
          name: name.trim(),
          sortOrder: order,
          active,
        };
        return isEdit && target
          ? configApi.updateLessonSubcategory(target.id, payload)
          : configApi.createLessonSubcategory(payload);
      }
      const payload: SaveLessonConfigPayload = { name: name.trim(), sortOrder: order, active };
      return isEdit && target ? configApi.updateLessonTag(target.id, payload) : configApi.createLessonTag(payload);
    },
    onSuccess: () => onSaved(kind, isEdit),
    onError: (error) => setFormError(getErrorMessage(error)),
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    setNameError('');
    setDomainError('');
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError(emptyNameError);
      return;
    }
    if (trimmed.length > maxNameLength) {
      setNameError(tooLongNameError);
      return;
    }
    const order = Number(sortOrder);
    if (sortOrder.trim() === '' || !Number.isInteger(order) || order < 0 || order > 9999) {
      setFormError(t('排序需为 0-9999 的整数。'));
      return;
    }
    if (kind === 'subcategory' && !domainId) {
      setDomainError(t('请选择所属一级模块领域。'));
      return;
    }
    mutation.mutate();
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!mutation.isPending) onClose();
      }}
      title={title}
      description={description}
      size="sm"
      busy={mutation.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            {t('取消')}
          </Button>
          <Button variant="primary" type="submit" form="lesson-config-form" loading={mutation.isPending}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <form id="lesson-config-form" className="form-grid" onSubmit={handleSubmit} noValidate>
        {formError && (
          <div className="form-error span-2" role="alert">
            <AlertCircle size={16} aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}
        {kind === 'subcategory' && (
          <Field
            label={t('所属一级模块领域')}
            required
            error={domainError}
            className="span-2"
            hint={
              subcategoryLockedDomain && target && 'materialCount' in target
                ? t('该二级分类已被 {count} 份材料引用，不能更换所属一级领域。', { count: target.materialCount })
                : undefined
            }
          >
            <select
              className="select"
              value={domainId}
              onChange={(event) => setDomainId(event.target.value ? Number(event.target.value) : '')}
              disabled={subcategoryLockedDomain}
            >
              {domains.length === 0 && <option value="">{t('暂无一级模块领域，请先新增')}</option>}
              {domains.map((domain) => (
                <option key={domain.id} value={domain.id}>
                  {domain.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label={nameLabel} required error={nameError} className="span-2">
          <input
            className="input"
            data-autofocus="true"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={maxNameLength}
            placeholder={namePlaceholder}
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
              <span className="checkbox-hint">{statusHint}</span>
            </span>
          </label>
        </div>
      </form>
    </Modal>
  );
}
