import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { useI18n } from '../preferences/PreferencesContext';

export function NotFoundPage() {
  const { t } = useI18n();
  return (
    <div className="notfound">
      <span className="notfound-icon">
        <Compass size={28} aria-hidden="true" />
      </span>
      <p className="notfound-code">404</p>
      <h1 className="notfound-title">{t('这里没有你要找的页面')}</h1>
      <p className="notfound-desc">{t('地址可能已变更，或者你没有权限进入这个页面。')}</p>
      <Link to="/board" className="btn btn-primary btn-md">
        <span>{t('回到敏捷看板')}</span>
      </Link>
    </div>
  );
}
