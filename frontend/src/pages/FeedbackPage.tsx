import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  CircleCheck,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  List as ListIcon,
  PieChart,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { downloadFile, getErrorMessage } from '../api/client';
import { departmentsApi, feedbackApi, type FeedbackQuery } from '../api/endpoints';
import type { FeedbackCategory, FeedbackItem, FeedbackStatus, UserOption } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ExpandableTextarea } from '../components/ExpandableTextarea';
import { FeedbackAnalyticsPanel } from '../components/FeedbackAnalyticsPanel';
import { Modal } from '../components/Modal';
import { RichTextEditor } from '../components/RichTextEditor';
import { RichTextView } from '../components/RichTextView';
import { useToast } from '../components/Toast';
import { Avatar, Button, EmptyState, ErrorPane, Field, LoadingPane, PageHeader, Pagination } from '../components/ui';
import { UserPicker } from '../components/UserPicker';
import { formatDateTime } from '../lib/date';
import { FEEDBACK_CATEGORIES, FEEDBACK_STATUSES, categoryLabel, feedbackStatusLabel } from '../lib/feedback';
import { useDebouncedValue } from '../lib/hooks';
import { normalizeRichText } from '../lib/richText';
import { resolveRoleLevel } from '../lib/taskFlow';
import { useI18n } from '../preferences/PreferencesContext';

const PAGE_SIZE = 12;

/**
 * 意见反馈：支持类似任务管理的高级查询、任务列表 / 报表视图切换、导出 Excel / PDF；
 * 所有登录用户可提交、编辑自己未解决的反馈并查看处理进度；管理员可修改状态、标记已解决、删除与批量操作。
 */
export function FeedbackPage() {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const isAdmin = resolveRoleLevel(user) === 'admin';

  const [view, setView] = useState<'list' | 'report'>('list');
  const [keyword, setKeyword] = useState('');
  const keywordDebounced = useDebouncedValue(keyword.trim(), 300);
  const [category, setCategory] = useState<FeedbackCategory | ''>('');
  const [status, setStatus] = useState<FeedbackStatus | ''>('');
  const [departmentId, setDepartmentId] = useState<number | ''>('');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [submitter, setSubmitter] = useState<UserOption | null>(null);
  const [sectionId, setSectionId] = useState<number | ''>('');
  const [submitterKeyword, setSubmitterKeyword] = useState('');
  const [departmentKeyword, setDepartmentKeyword] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [onlyMine, setOnlyMine] = useState(false);
  const [page, setPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [idsLoading, setIdsLoading] = useState(false);
  const [formState, setFormState] = useState<{ open: boolean; target: FeedbackItem | null }>({ open: false, target: null });
  const [detailId, setDetailId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FeedbackItem | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [batchStatus, setBatchStatus] = useState<FeedbackStatus>('resolved');
  const [confirmBatch, setConfirmBatch] = useState<'status' | 'delete' | null>(null);
  const [batchError, setBatchError] = useState('');
  const [exporting, setExporting] = useState<'xlsx' | 'pdf' | null>(null);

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

  const filters = useMemo<FeedbackQuery>(
    () => ({
      keyword: keywordDebounced,
      category,
      status,
      submitterId: onlyMine ? (user?.id ?? '') : (submitter?.id ?? ''),
      departmentId,
      sectionId,
      submitterKeyword: submitterKeyword.trim(),
      departmentKeyword: departmentKeyword.trim(),
      from,
      to,
    }),
    [keywordDebounced, category, status, onlyMine, user?.id, submitter, departmentId, sectionId, submitterKeyword, departmentKeyword, from, to],
  );

  const advancedCount =
    (submitter ? 1 : 0) +
    (submitterKeyword.trim() ? 1 : 0) +
    (departmentKeyword.trim() ? 1 : 0) +
    (sectionId ? 1 : 0) +
    (from ? 1 : 0) +
    (to ? 1 : 0) +
    (onlyMine ? 1 : 0);
  const hasFilters =
    Boolean(keyword.trim() || category || status || departmentId) || advancedCount > 0;

  useEffect(() => {
    setPage(1);
    setSelectedIds([]);
  }, [filters]);

  const listQuery = useQuery({
    queryKey: ['feedback', 'list', filters, page],
    queryFn: () => feedbackApi.list({ ...filters, page, pageSize: PAGE_SIZE }),
    placeholderData: keepPreviousData,
    enabled: view === 'list',
  });
  const items = listQuery.data?.items ?? [];
  const total = listQuery.data?.total ?? 0;

  const refreshFeedback = () => {
    queryClient.invalidateQueries({ queryKey: ['feedback'] });
  };

  const statusMutation = useMutation({
    mutationFn: (vars: { id: number; status: FeedbackStatus }) =>
      feedbackApi.updateStatus(vars.id, { status: vars.status }),
    onSuccess: () => {
      toast.success(t('反馈状态已更新'));
      refreshFeedback();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => feedbackApi.remove(id),
    onSuccess: () => {
      toast.success(t('意见反馈已删除'));
      setDeleteTarget(null);
      setDeleteError('');
      refreshFeedback();
    },
    onError: (error) => setDeleteError(getErrorMessage(error)),
  });

  const batchMutation = useMutation({
    mutationFn: () =>
      confirmBatch === 'delete'
        ? feedbackApi.batchDelete(selectedIds)
        : feedbackApi.batchStatus(selectedIds, { status: batchStatus }),
    onSuccess: (result) => {
      toast.success(
        confirmBatch === 'delete'
          ? t('已批量删除 {count} 条意见反馈', { count: result.affected })
          : t('已批量更新 {count} 条意见反馈的状态', { count: result.affected }),
      );
      setConfirmBatch(null);
      setBatchError('');
      setSelectedIds([]);
      refreshFeedback();
    },
    onError: (error) => setBatchError(getErrorMessage(error)),
  });

  const clearAdvanced = () => {
    setSubmitter(null);
    setSectionId('');
    setSubmitterKeyword('');
    setDepartmentKeyword('');
    setFrom('');
    setTo('');
    setOnlyMine(false);
  };

  const clearFilters = () => {
    setKeyword('');
    setCategory('');
    setStatus('');
    setDepartmentId('');
    clearAdvanced();
  };

  const handleDepartmentChange = (value: string) => {
    setDepartmentId(value ? Number(value) : '');
    setSectionId('');
  };

  const handleExport = async (format: 'xlsx' | 'pdf') => {
    if (exporting) return;
    setExporting(format);
    try {
      const name = await downloadFile(
        feedbackApi.exportPath(filters, format, locale === 'en' ? 'en' : 'zh'),
        `beichen-feedback.${format}`,
      );
      toast.success(t('已导出 {name}', { name }));
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setExporting(null);
    }
  };

  const toggleSelected = (id: number) =>
    setSelectedIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  const allPageSelected = items.length > 0 && items.every((item) => selectedIds.includes(item.id));
  const togglePageSelected = () => {
    const pageIds = items.map((item) => item.id);
    setSelectedIds((current) => {
      if (pageIds.every((id) => current.includes(id))) return current.filter((id) => !pageIds.includes(id));
      return Array.from(new Set([...current, ...pageIds]));
    });
  };
  const selectAllFiltered = async () => {
    setIdsLoading(true);
    try {
      setSelectedIds(await feedbackApi.ids(filters));
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setIdsLoading(false);
    }
  };
  const invertSelection = async () => {
    setIdsLoading(true);
    try {
      const filteredIds = await feedbackApi.ids(filters);
      setSelectedIds(filteredIds.filter((id) => !selectedIds.includes(id)));
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setIdsLoading(false);
    }
  };

  return (
    <div className="page feedback-page">
      <PageHeader
        title={t('意见反馈')}
        description={t('使用系统过程中遇到的任何问题或改进建议都可以在这里直接填写反馈；支持高级查询、列表 / 报表视图与导出 Excel / PDF，管理员处理完成后可标记「已解决」并维护状态或删除。')}
        actions={
          <div className="board-head-actions">
            <div className="segmented board-view-switch" role="group" aria-label={t('意见反馈视图')}>
              <button
                type="button"
                className={`segmented-btn ${view === 'list' ? 'is-active' : ''}`}
                onClick={() => setView('list')}
                aria-pressed={view === 'list'}
              >
                <ListIcon size={14} aria-hidden="true" />
                {t('反馈列表')}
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
              variant="secondary"
              icon={<FileSpreadsheet size={15} />}
              loading={exporting === 'xlsx'}
              disabled={exporting !== null}
              onClick={() => void handleExport('xlsx')}
            >
              {t('导出 Excel')}
            </Button>
            <Button
              variant="secondary"
              icon={<FileText size={15} />}
              loading={exporting === 'pdf'}
              disabled={exporting !== null}
              onClick={() => void handleExport('pdf')}
            >
              {t('导出 PDF')}
            </Button>
            <Button
              variant="primary"
              icon={<Plus size={16} />}
              onClick={() => setFormState({ open: true, target: null })}
            >
              {t('新建反馈')}
            </Button>
          </div>
        }
      />

      <div className="filter-bar feedback-filter-bar" role="search" aria-label={t('意见反馈筛选')}>
        <label className="filter-search">
          <Search size={15} aria-hidden="true" />
          <input
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder={t('模糊搜索标题、内容、提交人、部门、科室')}
            aria-label={t('模糊搜索意见反馈')}
          />
        </label>
        <select
          className="select filter-select"
          value={category}
          onChange={(event) => setCategory(event.target.value as FeedbackCategory | '')}
          aria-label={t('按反馈类型筛选')}
        >
          <option value="">{t('全部类型')}</option>
          {FEEDBACK_CATEGORIES.map((item) => (
            <option key={item} value={item}>
              {categoryLabel(item)}
            </option>
          ))}
        </select>
        <select
          className="select filter-select"
          value={status}
          onChange={(event) => setStatus(event.target.value as FeedbackStatus | '')}
          aria-label={t('按反馈状态筛选')}
        >
          <option value="">{t('全部状态')}</option>
          {FEEDBACK_STATUSES.map((item) => (
            <option key={item} value={item}>
              {feedbackStatusLabel(item)}
            </option>
          ))}
        </select>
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
        <div className="advanced-panel" aria-label={t('意见反馈高级查询条件')}>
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
              <span className="field-label">{t('提交人')}</span>
              <UserPicker
                value={submitter}
                onChange={setSubmitter}
                placeholder={t('输入姓名/账号搜索提交人')}
                ariaLabel={t('按提交人筛选')}
                departmentId={departmentId}
                allowClear
              />
            </div>
            <label className="field">
              <span className="field-label">{t('提交人姓名 / 账号（模糊）')}</span>
              <input
                className="input"
                value={submitterKeyword}
                onChange={(event) => setSubmitterKeyword(event.target.value)}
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
              <span className="field-label">{t('提交日期从')}</span>
              <input className="input" type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">{t('提交日期至')}</span>
              <input className="input" type="date" value={to} onChange={(event) => setTo(event.target.value)} />
            </label>
            <div className="field feedback-mine-field">
              <span className="field-label">{t('提交人范围')}</span>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={onlyMine}
                  onChange={(event) => setOnlyMine(event.target.checked)}
                />
                <span>
                  <span className="checkbox-title">{t('只看我提交的反馈')}</span>
                </span>
              </label>
            </div>
          </div>
        </div>
      )}

      {view === 'report' ? (
        <FeedbackAnalyticsPanel filters={filters} />
      ) : (
        <>
          {isAdmin && (
            <div className="batch-toolbar feedback-batch-toolbar" role="toolbar" aria-label={t('意见反馈批量操作')}>
              <div className="batch-toolbar-left">
                <Button variant="secondary" size="sm" onClick={togglePageSelected} disabled={items.length === 0}>
                  {allPageSelected ? t('取消全选本页') : t('全选本页')}
                </Button>
                <Button variant="secondary" size="sm" onClick={() => void selectAllFiltered()} loading={idsLoading}>
                  {t('全选筛选结果')}
                </Button>
                <Button variant="secondary" size="sm" onClick={() => void invertSelection()} loading={idsLoading}>
                  {t('反选')}
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setSelectedIds([])} disabled={selectedIds.length === 0}>
                  {t('清空选择')}
                </Button>
                <span className="batch-selected-count">{t('已选 {selected} 条', { selected: selectedIds.length })}</span>
              </div>
              <div className="batch-toolbar-right">
                <select
                  className="select batch-status-select"
                  value={batchStatus}
                  onChange={(event) => setBatchStatus(event.target.value as FeedbackStatus)}
                  aria-label={t('批量修改状态')}
                  disabled={selectedIds.length === 0}
                >
                  {FEEDBACK_STATUSES.map((item) => (
                    <option key={item} value={item}>
                      {feedbackStatusLabel(item)}
                    </option>
                  ))}
                </select>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<CircleCheck size={14} />}
                  disabled={selectedIds.length === 0}
                  onClick={() => {
                    setBatchError('');
                    setConfirmBatch('status');
                  }}
                >
                  {t('批量改状态')}
                </Button>
                <Button
                  variant="danger-ghost"
                  size="sm"
                  icon={<Trash2 size={14} />}
                  disabled={selectedIds.length === 0}
                  onClick={() => {
                    setBatchError('');
                    setConfirmBatch('delete');
                  }}
                >
                  {t('批量删除')}
                </Button>
              </div>
            </div>
          )}

          <section className="panel feedback-list-panel">
            {listQuery.isLoading ? (
              <LoadingPane label={t('正在加载意见反馈…')} />
            ) : listQuery.isError ? (
              <ErrorPane message={getErrorMessage(listQuery.error)} onRetry={() => void listQuery.refetch()} />
            ) : items.length === 0 ? (
              <EmptyState
                title={t('暂无意见反馈')}
                description={
                  hasFilters
                    ? t('换一个筛选条件或清空筛选试试。')
                    : t('使用过程中遇到的任何问题或改进建议，都可以点击「新建反馈」告诉我们。')
                }
              />
            ) : (
              <div className="table-scroll">
                <table className="data-table feedback-table">
                  <thead>
                    <tr>
                      {isAdmin && (
                        <th className="checkbox-cell">
                          <input
                            type="checkbox"
                            checked={allPageSelected}
                            onChange={togglePageSelected}
                            aria-label={t('全选本页意见反馈')}
                          />
                        </th>
                      )}
                      <th>{t('反馈标题')}</th>
                      <th>{t('类型')}</th>
                      <th>{t('状态')}</th>
                      <th>{t('提交人')}</th>
                      <th>{t('提交时间')}</th>
                      <th>{t('解决时间')}</th>
                      <th className="th-actions">{t('操作')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item) => (
                      <tr
                        key={item.id}
                        data-feedback-id={item.id}
                        className={selectedIds.includes(item.id) ? 'row-selected' : ''}
                      >
                        {isAdmin && (
                          <td className="checkbox-cell">
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(item.id)}
                              onChange={() => toggleSelected(item.id)}
                              aria-label={t('选择反馈 {title}', { title: item.title })}
                            />
                          </td>
                        )}
                        <td>
                          <button
                            type="button"
                            className="feedback-title-btn"
                            onClick={() => setDetailId(item.id)}
                            title={item.title}
                          >
                            {item.title}
                          </button>
                          <span className="feedback-row-meta">
                            {item.departmentName}
                            {item.sectionName ? ` · ${item.sectionName}` : ''}
                          </span>
                        </td>
                        <td>
                          <span className={`feedback-category feedback-category-${item.category}`}>
                            {categoryLabel(item.category)}
                          </span>
                        </td>
                        <td>
                          {isAdmin ? (
                            <select
                              className={`select select-sm feedback-inline-status feedback-status-${item.status}`}
                              value={item.status}
                              disabled={statusMutation.isPending}
                              aria-label={t('修改反馈状态')}
                              onChange={(event) =>
                                statusMutation.mutate({ id: item.id, status: event.target.value as FeedbackStatus })
                              }
                            >
                              {FEEDBACK_STATUSES.map((next) => (
                                <option key={next} value={next}>
                                  {feedbackStatusLabel(next)}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className={`feedback-status feedback-status-${item.status}`}>
                              {feedbackStatusLabel(item.status)}
                            </span>
                          )}
                        </td>
                        <td>
                          <span className="cell-person">
                            <Avatar name={item.submitterName} id={item.submitterId} size="sm" />
                            <span className="feedback-submitter-text">
                              <span className="feedback-submitter-name">{item.submitterName}</span>
                              <span className="feedback-submitter-username">@{item.submitterUsername}</span>
                            </span>
                          </span>
                        </td>
                        <td className="cell-muted">{formatDateTime(item.createdAt)}</td>
                        <td className="cell-muted">{item.resolvedAt ? formatDateTime(item.resolvedAt) : '—'}</td>
                        <td className="cell-actions">
                          <div className="row-actions">
                            <button
                              type="button"
                              className="row-action"
                              title={item.canManage ? t('查看与处理') : t('查看详情')}
                              aria-label={t('查看反馈 {title}', { title: item.title })}
                              onClick={() => setDetailId(item.id)}
                            >
                              <Eye size={15} />
                            </button>
                            {item.canEdit && (
                              <button
                                type="button"
                                className="row-action"
                                title={t('编辑反馈')}
                                aria-label={t('编辑反馈 {title}', { title: item.title })}
                                onClick={() => setFormState({ open: true, target: item })}
                              >
                                <Edit3 size={15} />
                              </button>
                            )}
                            {item.canManage && (
                              <button
                                type="button"
                                className="row-action row-action-danger"
                                title={t('删除反馈')}
                                aria-label={t('删除反馈 {title}', { title: item.title })}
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
        </>
      )}

      <FeedbackFormModal
        open={formState.open}
        target={formState.target}
        onClose={() => setFormState({ open: false, target: null })}
        onSaved={() => {
          toast.success(formState.target ? t('意见反馈已更新') : t('意见反馈已提交'));
          refreshFeedback();
          if (!formState.target) {
            setView('list');
            setPage(1);
          }
          setFormState({ open: false, target: null });
        }}
      />

      <FeedbackDetailModal
        feedbackId={detailId}
        onClose={() => setDetailId(null)}
        onEdit={(item) => {
          setDetailId(null);
          setFormState({ open: true, target: item });
        }}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        title={t('删除意见反馈')}
        description={
          deleteTarget
            ? t('确认删除意见反馈「{title}」？删除后不可恢复。', { title: deleteTarget.title })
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

      <ConfirmDialog
        open={confirmBatch !== null}
        title={confirmBatch === 'delete' ? t('批量删除意见反馈') : t('批量修改反馈状态')}
        description={
          confirmBatch === 'delete'
            ? t('确认删除已选中的 {count} 条意见反馈？删除后不可恢复。', { count: selectedIds.length })
            : t('确认将已选中的 {count} 条意见反馈标记为「{status}」？', {
                count: selectedIds.length,
                status: feedbackStatusLabel(batchStatus),
              })
        }
        confirmLabel={confirmBatch === 'delete' ? t('确认删除') : t('确认修改')}
        danger={confirmBatch === 'delete'}
        pending={batchMutation.isPending}
        onCancel={() => {
          if (!batchMutation.isPending) {
            setConfirmBatch(null);
            setBatchError('');
          }
        }}
        onConfirm={() => batchMutation.mutate()}
      >
        {batchError && (
          <p className="confirm-error" role="alert">
            {batchError}
          </p>
        )}
      </ConfirmDialog>
    </div>
  );
}

function FeedbackFormModal({
  open,
  target,
  onClose,
  onSaved,
}: {
  open: boolean;
  target: FeedbackItem | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const isEdit = Boolean(target);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<FeedbackCategory>('issue');
  const [content, setContent] = useState('');
  const [errors, setErrors] = useState<{ title?: string; content?: string }>({});
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!open) return;
    setTitle(target?.title ?? '');
    setCategory(target?.category ?? 'issue');
    setContent(target?.content ?? '');
    setErrors({});
    setFormError('');
  }, [open, target]);

  const mutation = useMutation({
    mutationFn: (payload: { title: string; content: string; category: FeedbackCategory }) =>
      isEdit && target ? feedbackApi.update(target.id, payload) : feedbackApi.create(payload),
    onSuccess: onSaved,
    onError: (error) => setFormError(getErrorMessage(error)),
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    const next: { title?: string; content?: string } = {};
    if (!title.trim()) next.title = t('请填写反馈标题。');
    else if (title.trim().length > 200) next.title = t('反馈标题不能超过 200 个字符。');
    const normalized = normalizeRichText(content);
    if (!normalized) next.content = t('请填写反馈内容。');
    setErrors(next);
    if (Object.keys(next).length > 0 || !normalized) return;
    mutation.mutate({ title: title.trim(), content: normalized, category });
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!mutation.isPending) onClose();
      }}
      title={isEdit ? t('编辑意见反馈') : t('新建意见反馈')}
      description={
        isEdit
          ? t('仅未解决的反馈可编辑；管理员处理完成后将不能再修改内容。')
          : t('反馈提交后默认为「待处理」，系统开发者会根据反馈内容处理并更新状态为「处理中 / 已解决」。')
      }
      size="lg"
      busy={mutation.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            {t('取消')}
          </Button>
          <Button variant="primary" type="submit" form="feedback-form" loading={mutation.isPending}>
            {isEdit ? t('保存修改') : t('提交反馈')}
          </Button>
        </>
      }
    >
      <form id="feedback-form" className="form-grid" onSubmit={handleSubmit} noValidate>
        {formError && (
          <div className="form-error span-2" role="alert">
            <AlertCircle size={16} aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}
        <Field label={t('反馈标题')} required error={errors.title} className="span-2">
          <input
            className="input"
            data-autofocus="true"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={200}
            placeholder={t('例如：看板切换人员时加载较慢 / 希望支持导出 PDF')}
          />
        </Field>
        <Field label={t('反馈类型')} required hint={t('问题反馈：功能异常或体验问题；改进建议：希望新增或优化的功能；其他：其它意见。')}>
          <select
            className="select"
            value={category}
            onChange={(event) => setCategory(event.target.value as FeedbackCategory)}
          >
            {FEEDBACK_CATEGORIES.map((item) => (
              <option key={item} value={item}>
                {categoryLabel(item)}
              </option>
            ))}
          </select>
        </Field>
        <div className="field feedback-content-field span-2">
          <span className="field-label">
            {t('反馈内容')}
            <span className="field-req" aria-hidden="true"> *</span>
          </span>
          <RichTextEditor
            value={content}
            onChange={setContent}
            placeholder={t('请描述遇到的问题或改进建议：操作步骤、期望结果、使用场景等（支持字体、字号、颜色、背景色与全屏编辑）')}
            ariaLabel={t('反馈内容')}
            minHeight={170}
            disabled={mutation.isPending}
          />
          {errors.content && (
            <span className="field-error" role="alert">
              {errors.content}
            </span>
          )}
        </div>
      </form>
    </Modal>
  );
}

function FeedbackDetailModal({
  feedbackId,
  onClose,
  onEdit,
}: {
  feedbackId: number | null;
  onClose: () => void;
  onEdit: (item: FeedbackItem) => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['feedback', 'detail', feedbackId],
    queryFn: () => feedbackApi.get(feedbackId as number),
    enabled: feedbackId !== null,
  });
  const item = query.data;
  const [status, setStatus] = useState<FeedbackStatus>('pending');
  const [handlerNote, setHandlerNote] = useState('');

  useEffect(() => {
    if (!item) return;
    setStatus(item.status);
    setHandlerNote(item.handlerNote ?? '');
  }, [item?.id, item?.status, item?.handlerNote]); // eslint-disable-line react-hooks/exhaustive-deps

  const mutation = useMutation({
    mutationFn: () => {
      if (feedbackId === null) throw new Error('missing feedback');
      return feedbackApi.updateStatus(feedbackId, { status, handlerNote });
    },
    onSuccess: () => {
      toast.success(t('处理结果已保存'));
      queryClient.invalidateQueries({ queryKey: ['feedback'] });
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  return (
    <Modal
      open={feedbackId !== null}
      onClose={() => {
        if (!mutation.isPending) onClose();
      }}
      title={item?.canManage ? t('查看与处理意见反馈') : t('意见反馈详情')}
      size="lg"
      busy={mutation.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            {t('关闭')}
          </Button>
          {item?.canEdit && (
            <Button variant="secondary" icon={<Edit3 size={15} />} onClick={() => onEdit(item)} disabled={mutation.isPending}>
              {t('编辑反馈内容')}
            </Button>
          )}
          {item?.canManage && (
            <Button variant="primary" type="submit" form="feedback-handle-form" loading={mutation.isPending}>
              {t('保存处理结果')}
            </Button>
          )}
        </>
      }
    >
      {query.isLoading ? (
        <LoadingPane label={t('正在加载反馈详情…')} />
      ) : query.isError ? (
        <ErrorPane message={getErrorMessage(query.error)} onRetry={() => void query.refetch()} />
      ) : item ? (
        <div className="feedback-detail">
          <header className="feedback-detail-head">
            <div className="feedback-detail-badges">
              <span className={`feedback-category feedback-category-${item.category}`}>{categoryLabel(item.category)}</span>
              <span className={`feedback-status feedback-status-${item.status}`}>{feedbackStatusLabel(item.status)}</span>
              <span className="feedback-detail-id">#{item.id}</span>
            </div>
            <h3 className="feedback-detail-title">{item.title}</h3>
            <p className="feedback-detail-meta">
              {t('提交人：{name}', { name: `${item.submitterName}（@${item.submitterUsername}）` })} · {item.departmentName}
              {item.sectionName ? ` · ${item.sectionName}` : ''} · {t('提交时间：{time}', { time: formatDateTime(item.createdAt) })}
            </p>
            {item.resolvedAt && (
              <p className="feedback-detail-meta">
                {t('解决时间：{time}', { time: formatDateTime(item.resolvedAt) })}
                {item.resolvedByName ? ` · ${t('处理人：{name}', { name: item.resolvedByName })}` : ''}
              </p>
            )}
          </header>

          <div className="feedback-detail-content">
            <RichTextView html={item.content} />
          </div>

          {item.canManage ? (
            <form
              id="feedback-handle-form"
              className="form-grid feedback-handle-form"
              onSubmit={(event) => {
                event.preventDefault();
                mutation.mutate();
              }}
              noValidate
            >
              <Field label={t('处理状态')} required>
                <select
                  className="select"
                  value={status}
                  onChange={(event) => setStatus(event.target.value as FeedbackStatus)}
                >
                  {FEEDBACK_STATUSES.map((next) => (
                    <option key={next} value={next}>
                      {feedbackStatusLabel(next)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field
                label={t('处理信息')}
                hint={t('标记为「已解决」时自动记录当前时间与操作人；改回待处理 / 处理中会清除解决信息。')}
              >
                <p className="feedback-resolve-info">
                  {item.resolvedAt
                    ? t('已由 {name} 于 {time} 标记解决', {
                        name: item.resolvedByName ?? '—',
                        time: formatDateTime(item.resolvedAt),
                      })
                    : t('尚未标记为已解决')}
                </p>
              </Field>
              <Field
                label={t('处理说明')}
                className="span-2"
                hint={t('可选，最多 1000 个字符；会展示在反馈详情中，并包含在导出的 Excel / PDF 中。')}
              >
                <ExpandableTextarea
                  className="textarea"
                  rows={3}
                  value={handlerNote}
                  onChange={(event) => setHandlerNote(event.target.value)}
                  maxLength={1000}
                  placeholder={t('例如：已在下个版本修复，并补充自动化测试')}
                />
              </Field>
            </form>
          ) : item.handlerNote ? (
            <div className="feedback-detail-note">
              <strong>{t('处理说明')}</strong>
              <p>{item.handlerNote}</p>
            </div>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}
