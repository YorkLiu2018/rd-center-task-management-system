import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, Search, X } from 'lucide-react';
import { usersApi } from '../api/endpoints';
import type { UserOption } from '../api/types';
import { useI18n } from '../preferences/PreferencesContext';
import { useDebouncedValue } from '../lib/hooks';
import { roleByCode, roleNameOf, useRoles } from '../lib/roles';
import { Avatar } from './ui';

interface UserPickerProps {
  value: UserOption | null;
  onChange: (user: UserOption | null) => void;
  placeholder?: string;
  disabled?: boolean;
  departmentId?: number | '';
  sectionId?: number | '';
  role?: string;
  allowClear?: boolean;
  autoFocus?: boolean;
  inputId?: string;
  className?: string;
  ariaLabel?: string;
}

export function userDisplayLabel(user: Pick<UserOption, 'name' | 'username'>, locale: 'zh' | 'en'): string {
  if (!user.username) return user.name;
  return locale === 'en' ? `${user.name} (${user.username})` : `${user.name}（${user.username}）`;
}

export function toUserOption(user: {
  id: number;
  username: string;
  name: string;
  departmentId: number;
  departmentName: string;
  sectionId: number | null;
  sectionName: string | null;
  role?: string;
  active?: boolean;
}): UserOption {
  return {
    id: user.id,
    username: user.username,
    name: user.name,
    departmentId: user.departmentId,
    departmentName: user.departmentName,
    sectionId: user.sectionId,
    sectionName: user.sectionName,
    role: user.role as UserOption['role'],
    active: user.active,
  };
}

/** 远程模糊搜索人员选择器：输入姓名 / 用户名 / 部门 / 科室关键字，避免大量人员时下拉不可用。 */
export function UserPicker({
  value,
  onChange,
  placeholder,
  disabled = false,
  departmentId = '',
  sectionId = '',
  role = '',
  allowClear = true,
  autoFocus = false,
  inputId,
  className = '',
  ariaLabel,
}: UserPickerProps) {
  const { t, locale } = useI18n();
  const rolesQuery = useRoles();
  const roleOptions = rolesQuery.data ?? [];
  const isMemberRole = (code: string) => (roleByCode(roleOptions, code)?.level ?? code) === 'member';
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [inputValue, setInputValue] = useState(value ? userDisplayLabel(value, locale) : '');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const skipValueSyncRef = useRef(false);
  const [dropdownPos, setDropdownPos] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);

  const selectedLabel = value ? userDisplayLabel(value, locale) : '';

  useEffect(() => {
    if (skipValueSyncRef.current) {
      skipValueSyncRef.current = false;
      return;
    }
    setInputValue(value ? userDisplayLabel(value, locale) : '');
  }, [value?.id, locale]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!rootRef.current?.contains(target) && !dropdownRef.current?.contains(target)) setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [open]);

  /* 下拉层通过 Portal 挂到 body 并使用 fixed 定位，避免被弹窗或滚动容器裁剪。 */
  useEffect(() => {
    if (!open) return;
    const updatePosition = () => {
      const rect = rootRef.current?.getBoundingClientRect();
      if (!rect) return;
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      const width = Math.min(Math.max(rect.width, 280), viewportWidth - 16);
      const left = Math.min(Math.max(8, rect.left), Math.max(8, viewportWidth - width - 8));
      const spaceBelow = viewportHeight - rect.bottom - 12;
      const spaceAbove = rect.top - 12;
      const openAbove = spaceBelow < 200 && spaceAbove > spaceBelow;
      const maxHeight = Math.max(140, Math.min(292, openAbove ? spaceAbove : spaceBelow));
      setDropdownPos(
        openAbove
          ? { bottom: viewportHeight - rect.top + 6, left, width, maxHeight }
          : { top: rect.bottom + 6, left, width, maxHeight },
      );
    };
    updatePosition();
    const handleReflow = () => updatePosition();
    window.addEventListener('resize', handleReflow);
    window.addEventListener('scroll', handleReflow, true);
    return () => {
      window.removeEventListener('resize', handleReflow);
      window.removeEventListener('scroll', handleReflow, true);
    };
  }, [open]);

  const searching = inputValue.trim() !== '' && inputValue !== selectedLabel;
  const debouncedKeyword = useDebouncedValue(searching ? inputValue.trim() : '', 250);

  const query = useQuery({
    queryKey: ['users', 'picker', { keyword: debouncedKeyword, departmentId, sectionId, role }],
    queryFn: () =>
      usersApi.search({
        keyword: debouncedKeyword,
        departmentId,
        sectionId,
        role,
        status: 'active',
        page: 1,
        pageSize: 20,
      }),
    enabled: open && !disabled,
    staleTime: 20_000,
  });

  const options = useMemo<UserOption[]>(() => (query.data?.items ?? []).map(toUserOption), [query.data]);

  useEffect(() => {
    setActiveIndex(0);
  }, [debouncedKeyword, open]);

  const select = (option: UserOption) => {
    onChange(option);
    setInputValue(userDisplayLabel(option, locale));
    setOpen(false);
  };

  const clear = () => {
    onChange(null);
    setInputValue('');
    setOpen(true);
    inputRef.current?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((index) => (options.length === 0 ? 0 : Math.min(options.length - 1, index + 1)));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => Math.max(0, index - 1));
    } else if (event.key === 'Enter') {
      if (open && options[activeIndex]) {
        event.preventDefault();
        select(options[activeIndex]);
      }
    } else if (event.key === 'Escape') {
      setOpen(false);
      setInputValue(value ? userDisplayLabel(value, locale) : '');
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  };

  const effectivePlaceholder = placeholder ?? t('输入姓名、用户名、部门或科室搜索');

  return (
    <div ref={rootRef} className={`user-picker ${className}`.trim()}>
      <div className={`user-picker-control ${open ? 'is-open' : ''} ${disabled ? 'is-disabled' : ''}`}>
        <Search size={14} aria-hidden="true" className="user-picker-search-icon" />
        <input
          ref={inputRef}
          id={inputId}
          className="user-picker-input"
          role="combobox"
          aria-expanded={open}
          aria-controls={inputId ? `${inputId}-listbox` : undefined}
          aria-autocomplete="list"
          aria-label={ariaLabel ?? t('搜索并选择成员')}
          value={inputValue}
          placeholder={effectivePlaceholder}
          disabled={disabled}
          autoFocus={autoFocus}
          autoComplete="off"
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            setInputValue(event.target.value);
            if (value) {
              skipValueSyncRef.current = true;
              onChange(null);
            }
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
        />
        {allowClear && value && !disabled && (
          <button
            type="button"
            className="user-picker-icon-btn"
            onClick={clear}
            aria-label={t('清除已选成员')}
            title={t('清除')}
          >
            <X size={13} />
          </button>
        )}
        <button
          type="button"
          className="user-picker-icon-btn"
          onClick={() => {
            if (disabled) return;
            setOpen((current) => !current);
            inputRef.current?.focus();
          }}
          disabled={disabled}
          aria-label={t('展开成员列表')}
          tabIndex={-1}
        >
          <ChevronDown size={14} />
        </button>
      </div>

      {open &&
        !disabled &&
        dropdownPos &&
        createPortal(
          <div
            ref={dropdownRef}
            className="user-picker-dropdown"
            role="listbox"
            id={inputId ? `${inputId}-listbox` : undefined}
            style={{
              position: 'fixed',
              top: dropdownPos.top,
              bottom: dropdownPos.bottom,
              left: dropdownPos.left,
              width: dropdownPos.width,
              maxWidth: dropdownPos.width,
              maxHeight: dropdownPos.maxHeight,
              zIndex: 150,
            }}
          >
            {query.isLoading ? (
              <p className="user-picker-hint">{t('正在搜索成员…')}</p>
            ) : query.isError ? (
              <p className="user-picker-hint user-picker-error">{t('成员搜索失败，请重试。')}</p>
            ) : options.length === 0 ? (
              <p className="user-picker-hint">{t('没有找到匹配的成员')}</p>
            ) : (
              <>
                <ul className="user-picker-list">
                  {options.map((option, index) => (
                    <li key={option.id}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={value?.id === option.id}
                        className={`user-picker-option ${index === activeIndex ? 'is-active' : ''} ${
                          value?.id === option.id ? 'is-selected' : ''
                        }`}
                        onMouseEnter={() => setActiveIndex(index)}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => select(option)}
                      >
                        <Avatar name={option.name} id={option.id} size="sm" />
                        <span className="user-picker-option-main">
                          <span className="user-picker-option-name">
                            {option.name}
                            <span className="user-picker-option-username">@{option.username}</span>
                          </span>
                          <span className="user-picker-option-meta">
                            {option.departmentName}
                            {option.sectionName ? ` · ${option.sectionName}` : ''}
                            {option.role && !isMemberRole(option.role) ? ` · ${roleNameOf(roleOptions, option.role)}` : ''}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                {query.data && query.data.total > options.length && (
                  <p className="user-picker-hint">
                    {t('仅显示前 {shown} 条（共 {total} 条），请输入更多关键字缩小范围', {
                      shown: options.length,
                      total: query.data.total,
                    })}
                  </p>
                )}
              </>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}
