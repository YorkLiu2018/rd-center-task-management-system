import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Edit3, MessageSquare, Send, Trash2 } from 'lucide-react';
import { getErrorMessage } from '../api/client';
import { lessonsApi } from '../api/endpoints';
import type { LessonComment, LessonItem } from '../api/types';
import { formatDateTime } from '../lib/date';
import { lessonTypeTone } from '../lib/lessons';
import { normalizeRichText } from '../lib/richText';
import { useI18n } from '../preferences/PreferencesContext';
import { AttachmentManager } from './AttachmentManager';
import { ConfirmDialog } from './ConfirmDialog';
import { Modal } from './Modal';
import { RichTextEditor } from './RichTextEditor';
import { RichTextView } from './RichTextView';
import { useToast } from './Toast';
import { Avatar, Button, ErrorPane, LoadingPane } from './ui';

interface LessonDetailModalProps {
  lessonId: number | null;
  onClose: () => void;
  onEdit: (item: LessonItem) => void;
  onDeleted?: () => void;
}

/**
 * 经验教训材料详情：展示分类、领域、标签、上传人 / 审核人、富文本描述与附件（全员可下载），
 * 并提供评论区：全员可发表评论（富文本），评论作者可编辑 / 删除，材料创建者 / 上传人 / 管理员可删除评论或材料。
 */
export function LessonDetailModal({ lessonId, onClose, onEdit, onDeleted }: LessonDetailModalProps) {
  const { t } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['lessons', 'detail', lessonId],
    queryFn: () => lessonsApi.get(lessonId as number),
    enabled: lessonId !== null,
  });
  const item = query.data;
  const comments = item?.comments ?? [];

  const [commentText, setCommentText] = useState('');
  const [commentError, setCommentError] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingText, setEditingText] = useState('');
  const [editError, setEditError] = useState('');
  const [deleteComment, setDeleteComment] = useState<LessonComment | null>(null);
  const [deleteCommentError, setDeleteCommentError] = useState('');
  const [confirmDeleteLesson, setConfirmDeleteLesson] = useState(false);
  const [deleteLessonError, setDeleteLessonError] = useState('');

  useEffect(() => {
    setCommentText('');
    setCommentError('');
    setEditingId(null);
    setEditingText('');
    setEditError('');
    setDeleteComment(null);
    setDeleteCommentError('');
    setConfirmDeleteLesson(false);
    setDeleteLessonError('');
  }, [lessonId]);

  const refreshLessons = () => {
    queryClient.invalidateQueries({ queryKey: ['lessons'] });
  };

  const addCommentMutation = useMutation({
    mutationFn: (content: string) => lessonsApi.addComment(lessonId as number, content),
    onSuccess: () => {
      toast.success(t('评论已发表'));
      setCommentText('');
      setCommentError('');
      refreshLessons();
    },
    onError: (error) => setCommentError(getErrorMessage(error)),
  });

  const updateCommentMutation = useMutation({
    mutationFn: (vars: { commentId: number; content: string }) =>
      lessonsApi.updateComment(lessonId as number, vars.commentId, vars.content),
    onSuccess: () => {
      toast.success(t('评论已更新'));
      setEditingId(null);
      setEditingText('');
      setEditError('');
      refreshLessons();
    },
    onError: (error) => setEditError(getErrorMessage(error)),
  });

  const deleteCommentMutation = useMutation({
    mutationFn: (comment: LessonComment) => lessonsApi.deleteComment(lessonId as number, comment.id),
    onSuccess: () => {
      toast.success(t('评论已删除'));
      setDeleteComment(null);
      setDeleteCommentError('');
      refreshLessons();
    },
    onError: (error) => setDeleteCommentError(getErrorMessage(error)),
  });

  const deleteLessonMutation = useMutation({
    mutationFn: () => lessonsApi.remove(lessonId as number),
    onSuccess: () => {
      toast.success(t('经验教训材料已删除'));
      setConfirmDeleteLesson(false);
      setDeleteLessonError('');
      refreshLessons();
      onClose();
      onDeleted?.();
    },
    onError: (error) => setDeleteLessonError(getErrorMessage(error)),
  });

  const handleAddComment = () => {
    setCommentError('');
    const normalized = normalizeRichText(commentText);
    if (!normalized) {
      setCommentError(t('请填写评论内容。'));
      return;
    }
    addCommentMutation.mutate(normalized);
  };

  const handleSaveEdit = () => {
    if (editingId === null) return;
    setEditError('');
    const normalized = normalizeRichText(editingText);
    if (!normalized) {
      setEditError(t('请填写评论内容。'));
      return;
    }
    updateCommentMutation.mutate({ commentId: editingId, content: normalized });
  };

  const typeTone = item ? lessonTypeTone(item.typeCode) : 'custom';

  return (
    <>
      <Modal
        open={lessonId !== null}
        onClose={() => {
          if (!deleteLessonMutation.isPending) onClose();
        }}
        title={t('经验教训材料详情')}
        size="xl"
        busy={deleteLessonMutation.isPending}
        footer={
          <>
            <Button variant="secondary" onClick={onClose} disabled={deleteLessonMutation.isPending}>
              {t('关闭')}
            </Button>
            {item?.canDelete && (
              <Button
                variant="danger-ghost"
                icon={<Trash2 size={15} />}
                disabled={deleteLessonMutation.isPending}
                onClick={() => {
                  setDeleteLessonError('');
                  setConfirmDeleteLesson(true);
                }}
              >
                {t('删除材料')}
              </Button>
            )}
            {item?.canEdit && (
              <Button
                variant="primary"
                icon={<Edit3 size={15} />}
                disabled={deleteLessonMutation.isPending}
                onClick={() => onEdit(item)}
              >
                {t('编辑材料')}
              </Button>
            )}
          </>
        }
      >
        {query.isLoading ? (
          <LoadingPane label={t('正在加载经验教训材料…')} />
        ) : query.isError ? (
          <ErrorPane message={getErrorMessage(query.error)} onRetry={() => void query.refetch()} />
        ) : item ? (
          <div className="lesson-detail">
            <header className="lesson-detail-head">
              <div className="lesson-detail-badges">
                <span className={`lesson-type-badge lesson-type-${typeTone}`}>{item.typeName}</span>
                <span className="lesson-domain-path">
                  {item.domainName} · {item.subcategoryName}
                </span>
                <span className="lesson-detail-id">#{item.id}</span>
              </div>
              <h3 className="lesson-detail-title">{item.title}</h3>
              {item.tags.length > 0 && (
                <div className="lesson-detail-tags">
                  {item.tags.map((tag) => (
                    <span key={tag} className="lesson-tag-chip">
                      {tag}
                    </span>
                  ))}
                </div>
              )}
              <dl className="lesson-detail-meta-grid">
                <div className="lesson-detail-meta-item">
                  <dt>{t('上传人')}</dt>
                  <dd>
                    {item.uploaderName}（@{item.uploaderUsername}） · {item.departmentName}
                    {item.sectionName ? ` · ${item.sectionName}` : ''}
                  </dd>
                </div>
                <div className="lesson-detail-meta-item">
                  <dt>{t('审核人')}</dt>
                  <dd>
                    {item.reviewerName}（@{item.reviewerUsername}）
                  </dd>
                </div>
                <div className="lesson-detail-meta-item">
                  <dt>{t('创建人')}</dt>
                  <dd>{item.createdByName}</dd>
                </div>
                <div className="lesson-detail-meta-item">
                  <dt>{t('上传时间')}</dt>
                  <dd>{formatDateTime(item.createdAt)}</dd>
                </div>
                <div className="lesson-detail-meta-item">
                  <dt>{t('最近更新')}</dt>
                  <dd>{formatDateTime(item.updatedAt)}</dd>
                </div>
                <div className="lesson-detail-meta-item">
                  <dt>{t('附件 / 评论')}</dt>
                  <dd>
                    {t('{attachments} 个附件 · {comments} 条评论', {
                      attachments: item.attachmentCount,
                      comments: item.commentCount,
                    })}
                  </dd>
                </div>
              </dl>
            </header>

            <section className="lesson-detail-section">
              <h4 className="lesson-detail-section-title">
                <BookOpen size={15} aria-hidden="true" /> {t('材料描述')}
              </h4>
              <div className="lesson-detail-content">
                <RichTextView html={item.description} />
              </div>
            </section>

            {(item.canEdit || item.attachments.length > 0) && (
              <section className="lesson-detail-section lesson-detail-attachments" aria-label={t('附件材料')}>
                <AttachmentManager
                  entityType="lesson"
                  entityId={item.id}
                  attachments={item.attachments}
                  canEdit={item.canEdit}
                  onChanged={refreshLessons}
                />
              </section>
            )}

            <section className="lesson-detail-section lesson-comments" aria-label={t('评论区')}>
              <h4 className="lesson-detail-section-title">
                <MessageSquare size={15} aria-hidden="true" /> {t('评论（{count}）', { count: comments.length })}
              </h4>
              {comments.length === 0 ? (
                <p className="lesson-comments-empty">{t('暂无评论，欢迎分享你的看法或补充经验。')}</p>
              ) : (
                <ul className="lesson-comment-list">
                  {comments.map((comment) => (
                    <li key={comment.id} className="lesson-comment" data-comment-id={comment.id}>
                      <Avatar name={comment.userName} id={comment.userId} size="sm" />
                      <div className="lesson-comment-main">
                        <div className="lesson-comment-head">
                          <span className="lesson-comment-name">{comment.userName}</span>
                          <span className="lesson-comment-username">@{comment.userUsername}</span>
                          <span className="lesson-comment-org">
                            {comment.departmentName}
                            {comment.sectionName ? ` · ${comment.sectionName}` : ''}
                          </span>
                          <span className="lesson-comment-time">{formatDateTime(comment.createdAt)}</span>
                          {(comment.canEdit || comment.canDelete) && editingId !== comment.id && (
                            <span className="lesson-comment-actions">
                              {comment.canEdit && (
                                <button
                                  type="button"
                                  className="row-action"
                                  title={t('编辑评论')}
                                  aria-label={t('编辑评论')}
                                  onClick={() => {
                                    setEditingId(comment.id);
                                    setEditingText(comment.content);
                                    setEditError('');
                                  }}
                                >
                                  <Edit3 size={14} />
                                </button>
                              )}
                              {comment.canDelete && (
                                <button
                                  type="button"
                                  className="row-action row-action-danger"
                                  title={t('删除评论')}
                                  aria-label={t('删除评论')}
                                  onClick={() => {
                                    setDeleteCommentError('');
                                    setDeleteComment(comment);
                                  }}
                                >
                                  <Trash2 size={14} />
                                </button>
                              )}
                            </span>
                          )}
                        </div>
                        {editingId === comment.id ? (
                          <div className="lesson-comment-edit">
                            <RichTextEditor
                              value={editingText}
                              onChange={setEditingText}
                              placeholder={t('修改评论内容（支持字体、字号、颜色、背景色与全屏编辑）')}
                              ariaLabel={t('编辑评论内容')}
                              minHeight={90}
                              disabled={updateCommentMutation.isPending}
                            />
                            {editError && (
                              <span className="field-error" role="alert">
                                {editError}
                              </span>
                            )}
                            <div className="lesson-comment-edit-actions">
                              <Button
                                variant="secondary"
                                size="sm"
                                disabled={updateCommentMutation.isPending}
                                onClick={() => {
                                  setEditingId(null);
                                  setEditingText('');
                                  setEditError('');
                                }}
                              >
                                {t('取消')}
                              </Button>
                              <Button
                                variant="primary"
                                size="sm"
                                loading={updateCommentMutation.isPending}
                                onClick={handleSaveEdit}
                              >
                                {t('保存修改')}
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <div className="lesson-comment-content">
                            <RichTextView html={comment.content} />
                          </div>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              <div className="lesson-comment-form">
                <span className="lesson-comment-form-title">{t('发表评论')}</span>
                <RichTextEditor
                  value={commentText}
                  onChange={(value) => {
                    setCommentText(value);
                    if (commentError) setCommentError('');
                  }}
                  placeholder={t('写下你的评论、补充或改进建议（支持字体、字号、颜色、背景色与全屏编辑）')}
                  ariaLabel={t('评论内容')}
                  minHeight={100}
                  disabled={addCommentMutation.isPending}
                />
                {commentError && (
                  <span className="field-error" role="alert">
                    {commentError}
                  </span>
                )}
                <div className="lesson-comment-form-actions">
                  <Button
                    variant="primary"
                    icon={<Send size={14} />}
                    loading={addCommentMutation.isPending}
                    onClick={handleAddComment}
                  >
                    {t('发表评论')}
                  </Button>
                </div>
              </div>
            </section>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={deleteComment !== null}
        title={t('删除评论')}
        description={t('确认删除该评论？删除后不可恢复。')}
        confirmLabel={t('确认删除')}
        danger
        pending={deleteCommentMutation.isPending}
        onCancel={() => {
          if (!deleteCommentMutation.isPending) {
            setDeleteComment(null);
            setDeleteCommentError('');
          }
        }}
        onConfirm={() => {
          if (deleteComment) deleteCommentMutation.mutate(deleteComment);
        }}
      >
        {deleteCommentError && (
          <p className="confirm-error" role="alert">
            {deleteCommentError}
          </p>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={confirmDeleteLesson}
        title={t('删除经验教训材料')}
        description={
          item
            ? t('确认删除经验教训材料「{title}」？材料下的附件、标签与评论将一并删除，且不可恢复。', {
                title: item.title,
              })
            : undefined
        }
        confirmLabel={t('确认删除')}
        danger
        pending={deleteLessonMutation.isPending}
        onCancel={() => {
          if (!deleteLessonMutation.isPending) {
            setConfirmDeleteLesson(false);
            setDeleteLessonError('');
          }
        }}
        onConfirm={() => deleteLessonMutation.mutate()}
      >
        {deleteLessonError && (
          <p className="confirm-error" role="alert">
            {deleteLessonError}
          </p>
        )}
      </ConfirmDialog>
    </>
  );
}
