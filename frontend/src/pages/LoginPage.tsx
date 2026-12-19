import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Navigate, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Eye, EyeOff, KeyRound, LockKeyhole, Sunrise, UserRound } from 'lucide-react';
import { getErrorMessage } from '../api/client';
import { systemApi } from '../api/endpoints';
import { useAuth } from '../auth/AuthContext';
import { PreferenceControls } from '../components/PreferencesControls';
import { FullPageLoading } from '../components/ProtectedRoute';
import { formatBlockedDuration, formatDateCN, todayStr, weekdayLabel } from '../lib/date';
import { getDailyQuote } from '../lib/dailyQuote';
import { useI18n } from '../preferences/PreferencesContext';

const DEMO_ACCOUNTS = [
  { username: 'alice', name: '陈思远', role: '研发工程师' },
  { username: 'manager', name: '周明哲', role: '部门经理' },
  { username: 'admin', name: '林知远', role: '管理员' },
];

export function LoginPage() {
  const { user, loading, login } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const showDemoHints = import.meta.env.VITE_SHOW_DEMO_HINTS === 'true';
  const today = todayStr();
  const dailyQuote = getDailyQuote(today);
  const dailyQuoteText = t(dailyQuote);
  const contactQuery = useQuery({
    queryKey: ['system', 'contact'],
    queryFn: () => systemApi.contact(),
    staleTime: 300_000,
    retry: false,
  });
  const contact = contactQuery.data ?? { developerName: '刘昌元', email: 'liuchangyuan@btl-auto.com' };
  const initialHintQuery = useQuery({
    queryKey: ['system', 'initial-admin-hint'],
    queryFn: () => systemApi.initialAdminHint(),
    staleTime: 0,
    retry: false,
  });
  const initialHint =
    initialHintQuery.data?.show && initialHintQuery.data.username && initialHintQuery.data.password
      ? initialHintQuery.data
      : null;

  if (loading) return <FullPageLoading label={t('正在检查登录状态…')} />;
  if (user) return <Navigate to="/board" replace />;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (!username.trim() || !password) {
      setError(t('请输入用户名和密码。'));
      return;
    }
    setSubmitting(true);
    try {
      await login(username.trim(), password);
      navigate('/board', { replace: true });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (demoUsername: string) => {
    setUsername(demoUsername);
    setPassword('Demo@123');
    setError('');
  };

  return (
    <div className="login-page">
      <div className="login-prefs">
        <PreferenceControls />
      </div>

      <section className="login-poster" aria-label={t('研发中心北辰管理系统')}>
        <div className="poster-top">
          <div className="poster-brand">
            <span className="brand-mark">
              <Sunrise size={21} strokeWidth={2.2} aria-hidden="true" />
            </span>
            <div>
              <div className="brand-name">{t('研发中心北辰管理系统')}</div>
              <div className="brand-sub">{t('研发中心 · 任务与工时')}</div>
            </div>
          </div>
          <span className="poster-date">{formatDateCN(today, { weekday: true })}</span>
        </div>

        <div className="poster-copy">
          <h1 className="poster-marquee" aria-label={dailyQuoteText}>
            <span className="poster-marquee-track" aria-hidden="true">
              <span className="poster-marquee-item">{dailyQuoteText}</span>
              <span className="poster-marquee-item">{dailyQuoteText}</span>
            </span>
          </h1>
          <p className="poster-desc">
            {t('选中任何一位同事，十分钟过完进行中任务、计划工时、实际投入与阻塞。')}
            <br />
            {t('任务流转留痕，工时只有一个真相源。')}
          </p>
        </div>

        <div className="poster-board" aria-hidden="true">
          <div className="poster-board-head">
            <span className="poster-live-dot" />
            <span className="poster-board-name">{t('敏捷快照 · 软件开发部')}</span>
            <span className="poster-board-meta">14:03</span>
          </div>
          <div className="poster-metrics">
            <div className="poster-metric">
              <span className="poster-metric-label">{t('今日计划')}</span>
              <span className="poster-metric-value">
                8.3<small>h</small>
              </span>
            </div>
            <div className="poster-metric">
              <span className="poster-metric-label">{t('实际投入')}</span>
              <span className="poster-metric-value poster-metric-accent">
                4.0<small>h</small>
              </span>
            </div>
            <div className="poster-metric">
              <span className="poster-metric-label">{t('本周进度')}</span>
              <span className="poster-metric-value">
                16<small>/ 26h</small>
              </span>
            </div>
          </div>
          <div className="poster-beam">
            <div className="poster-beam-plan" />
            <div className="poster-beam-actual" />
          </div>
          <div className="poster-task">
            <span className="poster-task-chip poster-chip-blocked">{t('已阻塞')}</span>
            <span className="poster-task-title">{t('工时日志聚合查询优化')}</span>
            <span className="poster-task-time">{formatBlockedDuration(26)}</span>
          </div>
          <div className="poster-task">
            <span className="poster-task-chip poster-chip-progress">{t('进行中')}</span>
            <span className="poster-task-title">{t('敏捷看板个人视图联调')}</span>
            <span className="poster-task-time">5.5 / 12h</span>
          </div>
          <div className="poster-task poster-task-muted">
            <span className="poster-task-chip poster-chip-todo">{t('待开始')}</span>
            <span className="poster-task-title">{t('任务状态流转历史补全')}</span>
            <span className="poster-task-time">12 / 16</span>
          </div>
        </div>

        <div className="poster-foot">
          <span>{t('work_logs 唯一真相源')}</span>
          <span>{t('看板快照每 60 秒刷新')}</span>
          <span>{t('department_id 部门隔离')}</span>
        </div>
      </section>

      <section className="login-panel">
        <div className="login-card">
          <div className="login-heading">
            <p className="login-eyebrow">
              {t('{weekday} · 开始今天的工作', { weekday: weekdayLabel(today) })}
            </p>
            <h2 className="login-title">{t('登录研发中心北辰管理系统')}</h2>
            <p className="login-sub">{t('使用研发中心分配给你的账号，进入今天的敏捷看板。')}</p>
          </div>

          {initialHint && (
            <div className="initial-hint" role="status" aria-live="polite">
              <div className="initial-hint-head">
                <KeyRound size={15} aria-hidden="true" />
                <span>{t('首次登录默认管理员')}</span>
              </div>
              <p className="initial-hint-cred">
                <span className="initial-hint-label">{t('用户名')}</span>
                <code>{initialHint.username}</code>
                <span className="initial-hint-label">{t('默认密码')}</span>
                <code>{initialHint.password}</code>
              </p>
              {(initialHint.name || initialHint.departmentName) && (
                <p className="initial-hint-meta">
                  {[initialHint.name, initialHint.departmentName, initialHint.sectionName].filter(Boolean).join(' · ')}
                </p>
              )}
              <p className="initial-hint-note">
                {t('登录后请立即在「成员管理」修改管理员密码，并在「系统配置」维护部门与科室、再添加其它成员。修改密码后本提示会自动消失。')}
              </p>
              <button
                type="button"
                className="btn btn-secondary btn-sm initial-hint-fill"
                onClick={() => {
                  setUsername(initialHint.username ?? '');
                  setPassword(initialHint.password ?? '');
                  setError('');
                }}
              >
                <span>{t('填入默认管理员账号')}</span>
              </button>
            </div>
          )}

          <form className="login-form" onSubmit={handleSubmit} noValidate>
            {error && (
              <div className="form-error" role="alert">
                <AlertCircle size={16} aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <div className="field">
              <label className="field-label" htmlFor="login-username">
                {t('用户名')}
              </label>
              <span className="input-with-icon">
                <UserRound size={17} aria-hidden="true" />
                <input
                  id="login-username"
                  className="input"
                  name="username"
                  autoComplete="username"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  placeholder={t('例如：alice')}
                  autoFocus
                />
              </span>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="login-password">
                {t('密码')}
              </label>
              <span className="input-with-icon">
                <LockKeyhole size={17} aria-hidden="true" />
                <input
                  id="login-password"
                  className="input"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder={t('请输入密码')}
                />
                <button
                  type="button"
                  className="input-icon-btn"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? t('隐藏密码') : t('显示密码')}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </span>
            </div>

            <button type="submit" className="btn btn-primary btn-lg login-submit" disabled={submitting}>
              {submitting ? (
                <span className="login-submitting">
                  <span className="btn-spinner" aria-hidden="true" />
                  {t('正在登录…')}
                </span>
              ) : (
                <>
                  <span>{t('登录')}</span>
                  <ArrowRight size={17} aria-hidden="true" />
                </>
              )}
            </button>
          </form>

          {showDemoHints && (
            <div className="demo-box">
              <div className="demo-box-head">
                <span className="demo-box-title">{t('本地演示账号')}</span>
                <span className="demo-box-hint">{t('密码均为 Demo@123')}</span>
              </div>
              <div className="demo-list">
                {DEMO_ACCOUNTS.map((account) => (
                  <button
                    key={account.username}
                    type="button"
                    className="demo-account"
                    onClick={() => fillDemo(account.username)}
                  >
                    <span className="demo-account-name">
                      {account.name}
                      <span className="demo-account-role">{t(account.role)}</span>
                    </span>
                    <span className="demo-account-user">{account.username}</span>
                  </button>
                ))}
              </div>
              <p className="demo-box-foot">
                {t('点击填入账号与密码，再点「登录」。正式环境请使用管理员分配的账号。')}
              </p>
            </div>
          )}

          <p className="login-footnote">{t('研发中心内部系统 · 仅限授权成员使用')}</p>
          <p className="login-contact">
            {t('开发者：{name}', { name: contact.developerName })} ·{' '}
            <a href={`mailto:${contact.email}`}>{contact.email}</a>
          </p>
        </div>
      </section>
    </div>
  );
}
