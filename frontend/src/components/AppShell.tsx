import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  BookOpen,
  ClipboardList,
  Clock3,
  Gauge,
  LayoutGrid,
  Lightbulb,
  ListTodo,
  LogOut,
  Mail,
  MessageSquare,
  Settings,
  StickyNote,
  Sunrise,
  Users,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { useI18n } from '../preferences/PreferencesContext';
import { resolveRoleLevel, roleLabel } from '../lib/taskFlow';
import { PreferenceControls } from './PreferencesControls';
import { Avatar } from './ui';

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutGrid;
  end?: boolean;
}

const MAIN_NAV: NavItem[] = [
  { to: '/board', label: '敏捷看板', icon: LayoutGrid, end: true },
  { to: '/meetings', label: '会议纪要', icon: StickyNote },
  { to: '/tasks', label: '任务管理', icon: ListTodo },
  { to: '/work-logs', label: '工时日志', icon: Clock3 },
  { to: '/summary', label: '工时汇总', icon: BarChart3 },
  { to: '/load', label: '负荷管理', icon: Gauge },
  { to: '/reports', label: '系统报表', icon: ClipboardList },
  { to: '/lessons', label: '经验教训', icon: Lightbulb },
];

const ADMIN_NAV: NavItem[] = [
  { to: '/team', label: '成员管理', icon: Users },
  { to: '/system-config', label: '系统配置', icon: Settings },
];

const SUPPORT_NAV: NavItem[] = [
  { to: '/feedback', label: '意见反馈', icon: MessageSquare },
  { to: '/guide', label: '使用说明', icon: BookOpen },
  { to: '/contact', label: '联系我们', icon: Mail },
];

export function AppShell() {
  const { user, logout } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  if (!user) return null;

  const renderNavItem = (item: NavItem) => {
    const Icon = item.icon;
    return (
      <NavLink
        key={item.to}
        to={item.to}
        end={item.end}
        className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
      >
        <Icon size={17} strokeWidth={2} aria-hidden="true" />
        <span>{t(item.label)}</span>
      </NavLink>
    );
  };

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const deptSection = `${user.departmentName}${user.sectionName ? ` · ${user.sectionName}` : ''}`;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">
            <Sunrise size={21} strokeWidth={2.2} aria-hidden="true" />
          </span>
          <div className="brand-text">
            <div className="brand-name">{t('研发中心北辰管理系统')}</div>
            <div className="brand-sub">{t('研发中心 · 任务与工时')}</div>
          </div>
        </div>

        <nav className="nav" aria-label={t('工作台')}>
          <p className="nav-label">{t('工作台')}</p>
          {MAIN_NAV.map(renderNavItem)}
        </nav>

        {resolveRoleLevel(user) === 'admin' && (
          <nav className="nav nav-secondary" aria-label={t('管理中心')}>
            <p className="nav-label">{t('管理中心')}</p>
            {ADMIN_NAV.map(renderNavItem)}
          </nav>
        )}

        <nav className="nav nav-secondary" aria-label={t('支持')}>
          <p className="nav-label">{t('支持')}</p>
          {SUPPORT_NAV.map(renderNavItem)}
        </nav>

        <div className="sidebar-spacer" />

        <div className="sidebar-foot">
          <div className="sidebar-pref">
            <PreferenceControls />
          </div>
          <div className="user-chip">
            <Avatar name={user.name} id={user.id} size="md" />
            <div className="user-chip-text">
              <p className="user-chip-name">{user.name}</p>
              <p className="user-chip-role" title={`${roleLabel(user.role, user.roleName)} · ${deptSection}`}>
                {roleLabel(user.role, user.roleName)} · {deptSection}
              </p>
            </div>
          </div>
          <button type="button" className="logout-btn" onClick={handleLogout}>
            <LogOut size={15} aria-hidden="true" />
            <span>{t('退出登录')}</span>
          </button>
        </div>
      </aside>

      <main className="app-main">
        <Outlet />
      </main>
    </div>
  );
}
