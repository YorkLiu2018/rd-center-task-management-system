import { useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronDown,
  ChevronUp,
  Edit3,
  Eye,
  Lightbulb,
  List as ListIcon,
  MessageSquare,
  Paperclip,
  PieChart,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { getErrorMessage } from '../api/client';
import { departmentsApi, lessonsApi, type LessonQuery } from '../api/endpoints';
import type { LessonItem, UserOption } from '../api/types';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { LessonAnalyticsPanel } from '../components/LessonAnalyticsPanel';
import { LessonDetailModal } from '../components/LessonDetailModal';
import { LessonFormModal } from '../components/LessonFormModal';
import { useToast } from '../components/Toast';
import { Avatar, Button, EmptyState, ErrorPane, LoadingPane, PageHeader, Pagination } from '../components/ui';
import { UserPicker } from '../components/UserPicker';
import { formatDateTime } from '../lib/date';
import { lessonTypeTone } from '../lib/lessons';
import { useDebouncedValue } from '../lib/hooks';
import { useI18n } from '../preferences/PreferencesContext';

const PAGE_SIZE = 12;

/**
 * 经验教训：全员可上传 / 查阅 / 下载问题复盘报告、知识分享材料与可复用经验；
 * 支持标题、内容分类、一级领域 → 二级分类、标签、上传人、审核人等高级查询，以及报表视图统计。
 */
export function LessonsPage() {
  const { t } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [view, setView] = useState<'list' | 'report'>('list');
  const [keyword, setKeyword] = useState('');
  const keywordDebounced = useDebouncedValue(keyword.trim(), 300);
  const [type, setType] = useState('');
  const [domainId, setDomainId] = useState<number | ''>('');
  const [subcategoryId, setSubcategoryId] = useState<number | ''>('');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [tag, setTag] = useState('');
  const [uploader, setUploader] = useState<UserOption | null>(null);
  const [reviewer, setReviewer] = useState<UserOption | null>(null);
  const [uploaderKeyword, setUploaderKeyword] = useState('');
  const [reviewerKeyword, setReviewerKeyword] = useState('');
  const [tagKeyword, setTagKeyword] = useState('');
  const [departmentId, setDepartmentId] = useState<number | ''>('');
  const [departmentKeyword, setDepartmentKeyword] = useState('');
  const [sectionId, setSectionId] = useState<number | ''>('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [mineOnly, setMineOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [formState, setFormState] = useState<{ open: boolean; target: LessonItem | null }>({ open: false, target: null });
  const [detailId, setDetailId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<LessonItem | null>(null);
  const [deleteError, setDeleteError] = useState('');

  const optionsQuery = useQuery({
    queryKey: ['lessons', 'options'],
    queryFn: () => lessonsApi.options(),
    staleTime: 60_000,
  });
  const options = optionsQuery.data;
  const allDomains = options?.domains ?? [];

  const departmentsQuery = useQuery({
    queryKey: ['departments'],
    queryFn: () => departmentsApi.list(),
    staleTime: 60_000,
  });
  const sectionsQuery = useQuery({
    queryKey: ['departments', departmentId || 'all', 'sections'],
    queryFn: () => departmentsApi.sections(departmentId || undefined),
    staleTime: 60_000,
  });
  const departments = departmentsQuery.data ?? [];
  const sections = sectionsQuery.data ?? [];

  const filters = useMemo<LessonQuery>(
    () => ({
      keyword: keywordDebounced,
      type,
      domainId,
      subcategoryId,
      tag,
      uploaderId: uploader?.id ?? '',
      reviewerId: reviewer?.id ?? '',
      departmentId,
      sectionId,
      uploaderKeyword: uploaderKeyword.trim(),
      reviewerKeyword: reviewerKeyword.trim(),
      tagKeyword: tagKeyword.trim(),
      departmentKeyword: departmentKeyword.trim(),
      from,
      to,
      mineOnly,
    }),
    [
      keywordDebounced,
      type,
      domainId,
      subcategoryId,
      tag,
      uploader,
      reviewer,
      departmentId,
      sectionId,
      uploaderKeyword,
      reviewerKeyword,
      tagKeyword,
      departmentKeyword,
      from,
      to,
      mineOnly,
    ],
  );

  const advancedCount =
    (tag ? 1 : 0) +
    (uploader ? 1 : 0) +
    (reviewer ? 1 : 0) +
    (uploaderKeyword.trim() ? 1 : 0) +
    (reviewerKeyword.trim() ? 1 : 0) +
    (tagKeyword.trim() ? 1 : 0) +
    (departmentId ? 1 : 0) +
    (departmentKeyword.trim() ? 1 : 0) +
    (sectionId ? 1 : 0) +
    (from ? 1 : 0) +
    (to ? 1 : 0) +
    (mineOnly ? 1 : 0);
  const hasFilters = Boolean(keyword.trim() || type || domainId || subcategoryId) || advancedCount > 0;

  useEffect(() => {
    setPage(1);
  }, [filters]);

  const listQuery = useQuery({
    queryKey: ['lessons', 'list', filters, page],
    queryFn: () => lessonsApi.list({ ...filters, page, pageSize: PAGE_SIZE }),
    placeholderData: keepPreviousData,
    enabled: view === 'list',
  });
  const items = listQuery.data?.items ?? [];
  const total = listQuery.data?.total ?? 0;

  const refreshLessons = () => {
    queryClient.invalidateQueries({ queryKey: ['lessons'] });
  };

  const deleteMutation = useMutation({
    mutationFn: (id: number) => lessonsApi.remove(id),
    onSuccess: () => {
      toast.success(t('经验教训材料已删除'));
      setDeleteTarget(null);
      setDeleteError('');
      refreshLessons();
    },
    onError: (error) => setDeleteError(getErrorMessage(error)),
  });

  const typeFilterOptions = (options?.types ?? []).filter((item) => item.active || item.code === type);
  const domainSelectOptions = allDomains.filter((domain) => domain.active || domain.id === domainId);
  const subcategorySelectOptions = useMemo(() => {
    if (domainId) {
      const domain = allDomains.find((item) => item.id === domainId);
      return (domain?.subcategories ?? [])
        .filter((sub) => sub.active || sub.id === subcategoryId)
        .map((sub) => ({ id: sub.id, domainId: domain!.id, domainName: domain!.name, name: sub.name }));
    }
    return allDomains
      .filter((domain) => domain.active)
      .flatMap((domain) =>
        domain.subcategories
          .filter((sub) => sub.active || sub.id === subcategoryId)
          .map((sub) => ({ id: sub.id, domainId: domain.id, domainName: domain.name, name: sub.name })),
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options, domainId, subcategoryId]);
  const tagFilterOptions = (options?.tags ?? []).filter((item) => item.active || item.name === tag);

  const handleDomainChange = (value: string) => {
    const next = value ? Number(value) : '';
    setDomainId(next);
    if (next && subcategoryId) {
      const domain = allDomains.find((item) => item.id === next);
      if (!domain || !domain.subcategories.some((sub) => sub.id === subcategoryId)) setSubcategoryId('');
    }
  };

  const handleSubcategoryChange = (value: string) => {
    if (!value) {
      setSubcategoryId('');
      return;
    }
    const num = Number(value);
    setSubcategoryId(num);
    if (!domainId) {
      const found = allDomains.find((domain) => domain.subcategories.some((sub) => sub.id === num));
      if (found) setDomainId(found.id);
    }
  };

  const handleDepartmentChange = (value: string) => {
    setDepartmentId(value ? Number(value) : '');
    setSectionId('');
  };

  const clearAdvanced = () => {
    setTag('');
    setUploader(null);
    setReviewer(null);
    setUploaderKeyword('');
    setReviewerKeyword('');
    setTagKeyword('');
    setDepartmentId('');
    setDepartmentKeyword('');
    setSectionId('');
    setFrom('');
    setTo('');
    setMineOnly(false);
  };

  const clearFilters = () => {
    setKeyword('');
    setType('');
    setDomainId('');
    setSubcategoryId('');
    clearAdvanced();
  };

  return (
    <div className="page lessons-page">
      <PageHeader
        title={t('经验教训')}
        description={t('让问题复盘报告、知识分享材料与可复用经验在全员范围内可查可参考：支持按标题、内容分类、一级领域 / 二级分类、标签、上传人、审核人检索，以及报表视图统计；所有分类与标签选项均可在「系统配置 → 经验教训配置」中维护。')}
        actions={
          <div className="board-head-actions">
            <div className="segmented board-view-switch" role="group" aria-label={t('经验教训视图')}>
              <button
                type="button"
                className={`segmented-btn ${view === 'list' ? 'is-active' : ''}`}
                onClick={() => setView('list')}
                aria-pressed={view === 'list'}
              >
                <ListIcon size={14} aria-hidden="true" />
                {t('材料列表')}
              </button>
              <button
                type="button"
                className={`segmented-btn ${view === 'report' ? 'is-active' : ''}`}
                onClick={() => setView('report')}
                aria-pressed={view === 'report'}
              >
                <PieChart size={14} aria-hidden="true" />
                {t('报表视图')}
              </button>
            </div>
            <Button
              variant="primary"
              icon={<Upload size={15} />}
              onClick={() => setFormState({ open: true, target: null })}
            >
              {t('上传材料')}
            </Button>
          </div>
        }
      />

      <div className="filter-bar lessons-filter-bar" role="search" aria-label={t('经验教训筛选')}>
        <label className="filter-search">
          <Search size={15} aria-hidden="true" />
          <input
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder={t('模糊搜索标题、描述、上传人、审核人、领域、标签')}
            aria-label={t('模糊搜索经验教训')}
          />
        </label>
        <select
          className="select filter-select"
          value={type}
          onChange={(event) => setType(event.target.value)}
          aria-label={t('按内容分类筛选')}
        >
          <option value="">{t('全部类型')}</option>
          {typeFilterOptions.map((item) => (
            <option key={item.code} value={item.code}>
              {item.name}
            </option>
          ))}
        </select>
        <select
          className="select filter-select"
          value={domainId}
          onChange={(event) => handleDomainChange(event.target.value)}
          aria-label={t('按一级领域筛选')}
        >
          <option value="">{t('全部领域')}</option>
          {domainSelectOptions.map((domain) => (
            <option key={domain.id} value={domain.id}>
              {domain.name}
            </option>
          ))}
        </select>
        <select
          className="select filter-select"
          value={subcategoryId}
          onChange={(event) => handleSubcategoryChange(event.target.value)}
          aria-label={t('按二级分类筛选')}
        >
          <option value="">{t('全部二级分类')}</option>
          {subcategorySelectOptions.map((sub) => (
            <option key={sub.id} value={sub.id}>
              {domainId ? sub.name : `${sub.domainName} · ${sub.name}`}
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
        {hasFilters && (
          <Button variant="ghost" size="sm" icon={<X size={14} />} onClick={clearFilters}>
            {t('清空筛选')}
          </Button>
        )}
        {view === 'list' && (
          <span className="filter-count">
            {listQuery.data ? t('共 {count} 条', { count: total }) : t('加载中…')}
          </span>
        )}
      </div>

      {advancedOpen && (
        <div className="advanced-panel" aria-label={t('经验教训高级查询条件')}>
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
              <span className="field-label">{t('标签')}</span>
              <select className="select" value={tag} onChange={(event) => setTag(event.target.value)}>
                <option value="">{t('全部标签')}</option>
                {tagFilterOptions.map((option) => (
                  <option key={option.id} value={option.name}>
                    {option.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="field">
              <span className="field-label">{t('上传人')}</span>
              <UserPicker
                value={uploader}
                onChange={setUploader}
                placeholder={t('输入姓名/账号搜索上传人')}
                ariaLabel={t('按上传人筛选')}
                departmentId={departmentId}
                allowClear
              />
            </div>
            <div className="field">
              <span className="field-label">{t('审核人')}</span>
              <UserPicker
                value={reviewer}
                onChange={setReviewer}
                placeholder={t('输入姓名/账号搜索审核人')}
                ariaLabel={t('按审核人筛选')}
                allowClear
              />
            </div>
            <label className="field">
              <span className="field-label">{t('上传人姓名 / 账号（模糊）')}</span>
              <input
                className="input"
                value={uploaderKeyword}
                onChange={(event) => setUploaderKeyword(event.target.value)}
                placeholder={t('例如：陈思远 或 alice')}
              />
            </label>
            <label className="field">
              <span className="field-label">{t('审核人姓名 / 账号（模糊）')}</span>
              <input
                className="input"
                value={reviewerKeyword}
                onChange={(event) => setReviewerKeyword(event.target.value)}
                placeholder={t('例如：周明哲 或 manager')}
              />
            </label>
            <label className="field">
              <span className="field-label">{t('标签关键词（模糊）')}</span>
              <input
                className="input"
                value={tagKeyword}
                onChange={(event) => setTagKeyword(event.target.value)}
                placeholder={t('例如：EMC、复盘')}
              />
            </label>
            <label className="field">
              <span className="field-label">{t('部门')}</span>
              <select
                className="select"
                value={departmentId}
                onChange={(event) => handleDepartmentChange(event.target.value)}
              >
                <option value="">{t('全部部门')}</option>
                {departments.map((dept) => (
                  <option key={dept.id} value={dept.id}>
                    {dept.name}
                  </option>
                ))}
              </select>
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
              <span className="field-label">{t('科室')}</span>
              <select
                className="select"
                value={sectionId}
                onChange={(event) => setSectionId(event.target.value ? Number(event.target.value) : '')}
              >
                <option value="">{t('全部科室')}</option>
                {sections.map((section) => (
                  <option key={section.id} value={section.id}>
                    {section.departmentName} · {section.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">{t('上传日期从')}</span>
              <input className="input" type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">{t('上传日期至')}</span>
              <input className="input" type="date" value={to} onChange={(event) => setTo(event.target.value)} />
            </label>
            <div className="field lessons-mine-field">
              <span className="field-label">{t('上传人范围')}</span>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={mineOnly}
                  onChange={(event) => setMineOnly(event.target.checked)}
                />
                <span>
                  <span className="checkbox-title">{t('只看我上传 / 创建的')}</span>
                </span>
              </label>
            </div>
          </div>
        </div>
      )}

      {view === 'report' ? (
        <LessonAnalyticsPanel filters={filters} />
      ) : (
        <section className="panel lessons-list-panel">
          {listQuery.isLoading ? (
            <LoadingPane label={t('正在加载经验教训材料…')} />
          ) : listQuery.isError ? (
            <ErrorPane message={getErrorMessage(listQuery.error)} onRetry={() => void listQuery.refetch()} />
          ) : items.length === 0 ? (
            <EmptyState
              icon={<Lightbulb size={26} aria-hidden="true" />}
              title={t('暂无经验教训材料')}
              description={
                hasFilters
                  ? t('换一个筛选条件或清空筛选试试。')
                  : t('点击「上传材料」分享问题复盘报告、知识分享材料或可复用的经验方法。')
              }
              action={
                hasFilters ? undefined : (
                  <Button
                    variant="primary"
                    icon={<Plus size={16} />}
                    onClick={() => setFormState({ open: true, target: null })}
                  >
                    {t('上传第一份材料')}
                  </Button>
                )
              }
            />
          ) : (
            <div className="table-scroll">
              <table className="data-table lessons-table">
                <thead>
                  <tr>
                    <th>{t('材料标题')}</th>
                    <th>{t('内容分类')}</th>
                    <th>{t('模块领域')}</th>
                    <th>{t('上传人')}</th>
                    <th>{t('审核人')}</th>
                    <th>{t('附件 / 评论')}</th>
                    <th>{t('上传时间')}</th>
                    <th className="th-actions">{t('操作')}</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.id} data-lesson-id={item.id}>
                      <td>
                        <button
                          type="button"
                          className="lesson-title-btn"
                          onClick={() => setDetailId(item.id)}
                          title={item.title}
                        >
                          {item.title}
                        </button>
                        <span className="lesson-row-meta">
                          {item.departmentName}
                          {item.sectionName ? ` · ${item.sectionName}` : ''}
                        </span>
                        {item.tags.length > 0 && (
                          <span className="lesson-row-tags">
                            {item.tags.map((tagName) => (
                              <span key={tagName} className="lesson-tag-chip">
                                {tagName}
                              </span>
                            ))}
                          </span>
                        )}
                      </td>
                      <td>
                        <span className={`lesson-type-badge lesson-type-${lessonTypeTone(item.typeCode)}`}>
                          {item.typeName}
                        </span>
                      </td>
                      <td>
                        <span className="lesson-domain-text">
                          {item.domainName}
                          <small>{item.subcategoryName}</small>
                        </span>
                      </td>
                      <td>
                        <span className="cell-person">
                          <Avatar name={item.uploaderName} id={item.uploaderId} size="sm" />
                          <span className="lesson-person-text">
                            <span className="lesson-person-name">{item.uploaderName}</span>
                            <span className="lesson-person-username">@{item.uploaderUsername}</span>
                          </span>
                        </span>
                      </td>
                      <td>
                        <span className="lesson-person-text">
                          <span className="lesson-person-name">{item.reviewerName}</span>
                          <span className="lesson-person-username">@{item.reviewerUsername}</span>
                        </span>
                      </td>
                      <td>
                        <span className="lesson-row-stats">
                          <span className="lesson-stat" title={t('附件数')}>
                            <Paperclip size={13} aria-hidden="true" />
                            {item.attachmentCount}
                          </span>
                          <span className="lesson-stat" title={t('评论数')}>
                            <MessageSquare size={13} aria-hidden="true" />
                            {item.commentCount}
                          </span>
                        </span>
                      </td>
                      <td className="cell-muted">{formatDateTime(item.createdAt)}</td>
                      <td className="cell-actions">
                        <div className="row-actions">
                          <button
                            type="button"
                            className="row-action"
                            title={t('查看详情')}
                            aria-label={t('查看材料 {title}', { title: item.title })}
                            onClick={() => setDetailId(item.id)}
                          >
                            <Eye size={15} />
                          </button>
                          {item.canEdit && (
                            <button
                              type="button"
                              className="row-action"
                              title={t('编辑材料')}
                              aria-label={t('编辑材料 {title}', { title: item.title })}
                              onClick={() => setFormState({ open: true, target: item })}
                            >
                              <Edit3 size={15} />
                            </button>
                          )}
                          {item.canDelete && (
                            <button
                              type="button"
                              className="row-action row-action-danger"
                              title={t('删除材料')}
                              aria-label={t('删除材料 {title}', { title: item.title })}
                              onClick={() => {
                                setDeleteError('');
                                setDeleteTarget(item);
                              }}
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {listQuery.data && (
            <Pagination page={page} pageSize={PAGE_SIZE} total={listQuery.data.total} onPageChange={setPage} />
          )}
        </section>
      )}

      <LessonFormModal
        open={formState.open}
        target={formState.target}
        options={options}
        onClose={() => setFormState({ open: false, target: null })}
        onSaved={() => {
          toast.success(formState.target ? t('经验教训材料已更新') : t('经验教训材料已发布'));
          refreshLessons();
          if (!formState.target) {
            setView('list');
            setPage(1);
          }
          setFormState({ open: false, target: null });
        }}
        onAttachmentsChanged={refreshLessons}
      />

      <LessonDetailModal
        lessonId={detailId}
        onClose={() => setDetailId(null)}
        onEdit={(item) => {
          setDetailId(null);
          setFormState({ open: true, target: item });
        }}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        title={t('删除经验教训材料')}
        description={
          deleteTarget
            ? t('确认删除经验教训材料「{title}」？材料下的附件、标签与评论将一并删除，且不可恢复。', {
                title: deleteTarget.title,
              })
            : undefined
        }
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
        {deleteError && (
          <p className="confirm-error" role="alert">
            {deleteError}
          </p>
        )}
      </ConfirmDialog>
    </div>
  );
}
