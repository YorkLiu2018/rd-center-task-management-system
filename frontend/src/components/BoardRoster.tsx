import { useMemo, useState } from 'react';
import { Search, ShieldAlert } from 'lucide-react';
import type { BoardOverviewItem } from '../api/types';
import { useI18n } from '../preferences/PreferencesContext';
import { formatHours } from '../lib/date';
import { roleLabel } from '../lib/taskFlow';
import { Avatar } from './ui';

interface BoardRosterProps {
  users: BoardOverviewItem[];
  selectedUserId?: number;
  onSelect: (userId: number) => void;
}

export function BoardRoster({ users, selectedUserId, onSelect }: BoardRosterProps) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [department, setDepartment] = useState('all');

  const departments = useMemo(() => Array.from(new Set(users.map((item) => item.departmentName))), [users]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return users.filter(
      (item) =>
        (department === 'all' || item.departmentName === department) &&
        (term === '' ||
          item.name.toLowerCase().includes(term) ||
          (item.sectionName ?? '').toLowerCase().includes(term)),
    );
  }, [users, query, department]);

  const groups = useMemo(() => {
    const map = new Map<string, BoardOverviewItem[]>();
    for (const item of filtered) {
      const list = map.get(item.departmentName) ?? [];
      list.push(item);
      map.set(item.departmentName, list);
    }
    return Array.from(map.entries());
  }, [filtered]);

  return (
    <aside className="roster" aria-label={t('人员')}>
      <div className="roster-head">
        <div>
          <h2 className="roster-title">{t('人员')}</h2>
          <p className="roster-sub">{t('选一个人，开始过进展')}</p>
        </div>
        <span className="roster-total">{t('{count} 人', { count: users.length })}</span>
      </div>

      <label className="roster-search">
        <Search size={15} aria-hidden="true" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('搜索姓名或科室')}
          aria-label={t('搜索姓名或科室')}
        />
      </label>

      <div className="dept-chips" role="group" aria-label={t('按部门筛选')}>
        <button
          type="button"
          className={`dept-chip ${department === 'all' ? 'is-active' : ''}`}
          onClick={() => setDepartment('all')}
          aria-pressed={department === 'all'}
        >
          {t('全部')}
        </button>
        {departments.map((name) => (
          <button
            key={name}
            type="button"
            className={`dept-chip ${department === name ? 'is-active' : ''}`}
            onClick={() => setDepartment(name)}
            aria-pressed={department === name}
          >
            {name}
          </button>
        ))}
      </div>

      <div className="roster-list">
        {groups.length === 0 ? (
          <p className="roster-empty">{t('没有找到匹配的成员，换个关键词试试。')}</p>
        ) : (
          groups.map(([departmentName, people]) => (
            <div key={departmentName} className="roster-group">
              <p className="roster-group-title">
                <span>{departmentName}</span>
                <span>{people.length}</span>
              </p>
              {people.map((person) => {
                const active = person.userId === selectedUserId;
                return (
                  <button
                    key={person.userId}
                    type="button"
                    className={`person-item ${active ? 'is-active' : ''} ${person.blockedCount > 0 ? 'has-blocked' : ''}`}
                    onClick={() => onSelect(person.userId)}
                    aria-current={active ? 'true' : undefined}
                  >
                    <Avatar name={person.name} id={person.userId} size="md" />
                    <span className="person-main">
                      <span className="person-name-row">
                        <span className="person-name">{person.name}</span>
                        {person.role !== 'member' && <span className="person-role">{roleLabel(person.role)}</span>}
                      </span>
                      <span className="person-metrics">
                        {person.sectionName ? `${person.sectionName} · ` : ''}
                        {t('计划 {planned}h · 实际 {actual}h', {
                          planned: formatHours(person.plannedHours),
                          actual: formatHours(person.actualHours),
                        })}
                      </span>
                    </span>
                    <span className="person-side">
                      {person.blockedCount > 0 ? (
                        <span className="person-blocked" title={t('{count} 项任务阻塞', { count: person.blockedCount })}>
                          <ShieldAlert size={13} aria-hidden="true" />
                          {person.blockedCount}
                        </span>
                      ) : (
                        <span className="person-active-count">{t('{count} 项在办', { count: person.activeTaskCount })}</span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          ))
        )}
      </div>
    </aside>
  );
}
