import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, Copy, Database, Layers, Mail, MonitorSmartphone, Server, ShieldCheck, Sparkles, UserRound } from 'lucide-react';
import { getErrorMessage } from '../api/client';
import { systemApi } from '../api/endpoints';
import { ErrorPane, LoadingPane, PageHeader } from '../components/ui';
import { APP_VERSION } from '../lib/version';
import { useI18n } from '../preferences/PreferencesContext';

export function ContactPage() {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);

  const contactQuery = useQuery({
    queryKey: ['system', 'contact'],
    queryFn: () => systemApi.contact(),
    staleTime: 300_000,
  });

  const contact = contactQuery.data;
  const version = contact?.version || APP_VERSION;

  const copyEmail = async () => {
    if (!contact) return;
    try {
      await navigator.clipboard.writeText(contact.email);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="page contact-page">
      <PageHeader
        title={t('联系我们')}
        description={t('研发中心北辰管理系统的开发者与联系方式；使用中遇到问题、发现缺陷或有改进建议，欢迎随时联系。')}
      />

      {contactQuery.isLoading ? (
        <LoadingPane label={t('正在加载联系信息…')} />
      ) : contactQuery.isError ? (
        <ErrorPane message={getErrorMessage(contactQuery.error)} onRetry={() => void contactQuery.refetch()} />
      ) : contact ? (
        <div className="contact-layout">
          <section className="panel contact-card contact-card-main" aria-label={t('开发者信息')}>
            <div className="contact-avatar" aria-hidden="true">
              <UserRound size={38} />
            </div>
            <div className="contact-identity">
              <span className="contact-eyebrow">{t('系统开发者')}</span>
              <h2 className="contact-name">{contact.developerName}</h2>
              <p className="contact-role">{t('研发中心北辰管理系统 · 设计与开发')}</p>
              <div className="contact-email-row">
                <a className="contact-email" href={`mailto:${contact.email}`}>
                  <Mail size={17} aria-hidden="true" />
                  <span>{contact.email}</span>
                </a>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => void copyEmail()}
                  aria-label={t('复制邮箱地址')}
                >
                  {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                  <span>{copied ? t('已复制') : t('复制邮箱')}</span>
                </button>
              </div>
            </div>
          </section>

          <section className="panel contact-card" aria-label={t('系统简介')}>
            <div className="contact-about-head">
              <h2 className="panel-title">
                <Layers size={16} aria-hidden="true" /> {t('关于本系统')}
              </h2>
              <span className="contact-version" aria-label={t('当前版本 v{version}', { version })}>
                <Sparkles size={13} aria-hidden="true" />
                <span>{t('当前版本')}</span>
                <strong>v{version}</strong>
              </span>
            </div>
            <p className="contact-about">
              {t('研发中心北辰管理系统用于统一管理研发中心各部门、科室员工的每日 / 每周 / 每月任务，提供敏捷看板、工时日志、工时汇总与系统报表。工时以工时日志为唯一真相源，任务实际工时由数据库自动汇总。')}
            </p>
            <ul className="contact-facts">
              <li>
                <span className="contact-fact-icon">
                  <MonitorSmartphone size={15} aria-hidden="true" />
                </span>
                <span>{t('浏览器访问，B/S 架构，支持 Windows Server + IIS 部署')}</span>
              </li>
              <li>
                <span className="contact-fact-icon">
                  <Server size={15} aria-hidden="true" />
                </span>
                <span>ASP.NET Core 8 · Entity Framework Core · MySQL 8</span>
              </li>
              <li>
                <span className="contact-fact-icon">
                  <Database size={15} aria-hidden="true" />
                </span>
                <span>React 19 · TypeScript · Vite · TanStack Query</span>
              </li>
              <li>
                <span className="contact-fact-icon">
                  <ShieldCheck size={15} aria-hidden="true" />
                </span>
                <span>{t('支持三套皮肤、中英文界面与多角色权限控制')}</span>
              </li>
            </ul>
          </section>
        </div>
      ) : null}
    </div>
  );
}
