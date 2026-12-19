import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, CalendarDays, Clock3, Edit3, FileText, ListTodo, UsersRound } from 'lucide-react';
import { getErrorMessage } from '../api/client';
import { meetingsApi } from '../api/endpoints';
import type { MeetingMinuteBrief, MeetingTodo } from '../api/types';
import { formatDateCN, formatDateTime } from '../lib/date';
import { meetingTypeLabel, todoCanMaintain, todoStatusLabel, todoStatusTone } from '../lib/meeting';
import { formatProjectLabel } from '../lib/project';
import { useI18n } from '../preferences/PreferencesContext';
import { AttachmentLinks } from './AttachmentManager';
import { MeetingTodoEditModal } from './MeetingTodoEditModal';
import { RichTextView } from './RichTextView';
import { EmptyState, ErrorPane, LoadingPane, Avatar } from './ui';

interface MeetingTodoBoardProps {
  userId: number;
}

/** 敏捷看板中的独立「会议纪要与待办」看板：本人待办可维护直至关闭，并展示直接 / 间接下属待办进展。 */
export function MeetingTodoBoard({ userId }: MeetingTodoBoardProps) {
  const { t } = useI18n();
  const [editingTodo, setEditingTodo] = useState<MeetingTodo | null>(null);

  const boardQuery = useQuery({
    queryKey: ['meetings', 'todo-board', userId],
    queryFn: () => meetingsApi.todoBoard(userId),
    enabled: Boolean(userId),
    refetchInterval: 60_000,
  });
  const board = boardQuery.data;

  const renderTodo = (todo: MeetingTodo, showAssignee = false) => {
    const projectLabel = formatProjectLabel({
      customerName: todo.customerName,
      projectCode: todo.projectCode,
      projectNumber: todo.projectNumber,
    });
    const maintainable = todoCanMaintain(todo);
    return (
      <article key={todo.id} className={`meeting-todo-card ${todo.overdue ? 'is-overdue' : ''}`}>
        <header className="meeting-todo-card-head">
          <div className="meeting-todo-card-title-row">
            <span className={`todo-status-pill ${todoStatusTone(todo.status)}`}>{todoStatusLabel(todo.status)}</span>
            <h4 className="meeting-todo-card-title">{todo.title}</h4>
          </div>
          {maintainable && (
            <button
              type="button"
              className="row-action"
              title={t('编辑 / 更新进展')}
              aria-label={t('维护待办「{title}」', { title: todo.title })}
              onClick={() => setEditingTodo(todo)}
            >
              <Edit3 size={15} />
            </button>
          )}
        </header>
        {showAssignee && (
          <p className="meeting-todo-assignee">
            <Avatar name={todo.assigneeName} id={todo.assigneeId} size="sm" />
            <span>
              {todo.assigneeName}
              {todo.assigneeDepartmentName ? ` · ${todo.assigneeDepartmentName}` : ''}
              {todo.assigneeSectionName ? ` · ${todo.assigneeSectionName}` : ''}
            </span>
          </p>
        )}
        {todo.description && <RichTextView html={todo.description} className="meeting-todo-desc" />}
        {todo.attachments && todo.attachments.length > 0 && (
          <AttachmentLinks attachments={todo.attachments} compact className="meeting-todo-attachments" />
        )}
        <div className="meeting-todo-meta">
          <span>
            <FileText size={13} aria-hidden="true" /> {todo.meetingTitle}
          </span>
          <span>
            <CalendarDays size={13} aria-hidden="true" /> {formatDateCN(todo.meetingDate, { year: true })}
          </span>
          {todo.dueDate && (
            <span className={todo.overdue ? 'is-overdue' : ''}>
              <Clock3 size={13} aria-hidden="true" /> {t('截止')} {todo.dueDate}
              {todo.overdue ? ` · ${t('已逾期')}` : ''}
            </span>
          )}
          {projectLabel && <span className="meeting-todo-project">{projectLabel}</span>}
        </div>
        {todo.progressNote && (
          <p className="meeting-todo-progress">
            <strong>{t('最新进展')}：</strong>
            {todo.progressNote}
          </p>
        )}
        {todo.logs && todo.logs.length > 0 && (
          <details className="meeting-todo-logs">
            <summary>{t('进展记录（{count}）', { count: todo.logs.length })}</summary>
            <ul>
              {todo.logs.map((log) => (
                <li key={log.id}>
                  <span>{formatDateTime(log.createdAt)}</span>
                  <span>
                    {log.fromStatus ? `${todoStatusLabel(log.fromStatus)} → ` : ''}
                    {todoStatusLabel(log.toStatus)}
                  </span>
                  {log.note && <span>{log.note}</span>}
                  <span className="meeting-log-user">{log.createdByName}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </article>
    );
  };

  const renderMinutes = (minute: MeetingMinuteBrief) => {
    const projectLabel = formatProjectLabel({
      customerName: minute.customerName,
      projectCode: minute.projectCode,
      projectNumber: minute.projectNumber,
    });
    return (
      <article key={minute.id} className="meeting-board-minute-card">
        <header>
          <span className="meeting-type-pill">{meetingTypeLabel(minute.meetingType, minute.meetingTypeName)}</span>
          <strong>{minute.title}</strong>
          <span className="meeting-board-minute-date">{formatDateCN(minute.meetingDate, { year: true })}</span>
        </header>
        <p className="meeting-board-minute-meta">
          {minute.departmentName}
          {minute.sectionName ? ` · ${minute.sectionName}` : ''}
          {projectLabel ? ` · ${projectLabel}` : ''} · {t('创建人')} {minute.createdByName}
          {minute.location ? ` · ${minute.location}` : ''} · {t('主持人')} {minute.host}
        </p>
        {minute.content && <RichTextView html={minute.content} className="meeting-board-minute-text" />}
        {minute.decisions && (
          <div className="meeting-board-minute-text">
            <strong>{t('决议')}：</strong>
            <RichTextView html={minute.decisions} />
          </div>
        )}
        {minute.attachments && minute.attachments.length > 0 && (
          <AttachmentLinks attachments={minute.attachments} compact className="meeting-board-minute-attachments" />
        )}
        {minute.todos.length > 0 && (
          <ul className="meeting-board-minute-todos">
            {minute.todos.map((todo) => (
              <li key={todo.id}>
                <span className={`todo-status-pill ${todoStatusTone(todo.status)}`}>{todoStatusLabel(todo.status)}</span>
                <span className="meeting-board-minute-todo-title">{todo.title}</span>
                <span className="meeting-board-minute-todo-meta">
                  {todo.assigneeName}
                  {todo.dueDate ? ` · ${todo.dueDate}` : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
      </article>
    );
  };

  return (
    <section className="panel meeting-board" aria-label={t('会议纪要与待办看板')}>
      <header className="meeting-board-head">
        <div>
          <h3 className="meeting-board-title">
            <ListTodo size={17} aria-hidden="true" /> {t('会议纪要与待办')}
          </h3>
          <p className="meeting-board-sub">
            {board
              ? t('{name} 的独立会议纪要与待办看板：名下待办可维护编辑直至关闭；同时呈现直接 / 间接下属待办进展。', {
                  name: board.userName,
                })
              : t('独立会议纪要与待办看板')}
          </p>
        </div>
        {board && (
          <div className="meeting-board-chips">
            <span className="person-chip">{t('待处理 {count}', { count: board.openCount })}</span>
            <span className="person-chip">{t('处理中 {count}', { count: board.inProgressCount })}</span>
            <span className="person-chip">{t('已完成 {count}', { count: board.doneCount })}</span>
            <span className="person-chip">{t('已关闭 {count}', { count: board.closedCount })}</span>
            <span className={`person-chip ${board.overdueCount > 0 ? 'is-danger' : ''}`}>
              {t('逾期 {count}', { count: board.overdueCount })}
            </span>
          </div>
        )}
      </header>

      {boardQuery.isLoading ? (
        <LoadingPane label={t('正在读取会议纪要与待办…')} />
      ) : boardQuery.isError ? (
        <ErrorPane message={getErrorMessage(boardQuery.error)} onRetry={() => void boardQuery.refetch()} />
      ) : board ? (
        <>
          {board.directLeaderName || board.indirectLeaderName ? (
            <p className="meeting-board-leaders">
              {t('汇报关系')}：{t('直接领导')} {board.directLeaderName ?? '—'} · {t('间接领导')} {board.indirectLeaderName ?? '—'}
            </p>
          ) : null}
          <div className="meeting-board-columns">
            <div className="meeting-board-col">
              <h4 className="meeting-board-col-title">
                <ListTodo size={14} aria-hidden="true" /> {t('我的待办')}（{board.ownTodos.length}）
              </h4>
              {board.ownTodos.length === 0 ? (
                <p className="meeting-board-empty">{t('暂无指派给该成员的会议待办。')}</p>
              ) : (
                <div className="meeting-todo-list">{board.ownTodos.map((todo) => renderTodo(todo))}</div>
              )}
            </div>
            <div className="meeting-board-col">
              <h4 className="meeting-board-col-title">
                <UsersRound size={14} aria-hidden="true" /> {t('下属待办进展')}（{board.directReportTodos.length + board.indirectReportTodos.length}）
              </h4>
              {board.directReportTodos.length === 0 && board.indirectReportTodos.length === 0 ? (
                <p className="meeting-board-empty">{t('该成员没有直接下属（N+1）或间接下属（N+2）的待办。')}</p>
              ) : (
                <>
                  {board.directReportTodos.length > 0 && (
                    <div className="meeting-board-report-group">
                      <p className="meeting-board-report-label">{t('直接下属（N+1）待办')}</p>
                      <div className="meeting-todo-list">
                        {board.directReportTodos.map((todo) => renderTodo(todo, true))}
                      </div>
                    </div>
                  )}
                  {board.indirectReportTodos.length > 0 && (
                    <div className="meeting-board-report-group">
                      <p className="meeting-board-report-label">{t('间接下属（N+2）待办')}</p>
                      <div className="meeting-todo-list">
                        {board.indirectReportTodos.map((todo) => renderTodo(todo, true))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
          <div className="meeting-board-minutes-section">
            <h4 className="meeting-board-col-title">
              <FileText size={14} aria-hidden="true" /> {t('相关会议纪要')}（{board.minutes.length}）
            </h4>
            {board.minutes.length === 0 ? (
              <EmptyState
                icon={<AlertCircle size={20} aria-hidden="true" />}
                title={t('暂无相关会议纪要')}
                description={t('在「会议纪要」中创建的会议以及派发待办到该成员或其下属的会议会展示在这里。')}
              />
            ) : (
              <div className="meeting-board-minutes">{board.minutes.map(renderMinutes)}</div>
            )}
          </div>
        </>
      ) : null}

      <MeetingTodoEditModal open={editingTodo !== null} todo={editingTodo} onClose={() => setEditingTodo(null)} />
    </section>
  );
}
