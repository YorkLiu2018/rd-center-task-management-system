import { afterEach, describe, expect, it } from 'vitest';
import { setRuntimeLocale, translate, translateFor, localizeError } from './index';
import { enMessages } from './en';

afterEach(() => {
  setRuntimeLocale('zh');
});

describe('i18n 文案与错误本地化', () => {
  it('英文界面替换文案与占位符', () => {
    expect(translateFor('en', '研发中心北辰管理系统')).toBe('R&D Center Beichen Management System');
    expect(translateFor('en', '共 {count} 项', { count: 12 })).toBe('12 items');
    expect(translateFor('zh', '共 {count} 项', { count: 12 })).toBe('共 12 项');
  });

  it('未收录的键回退中文', () => {
    expect(translateFor('en', '这是一个尚未翻译的文案')).toBe('这是一个尚未翻译的文案');
  });

  it('translate 读取运行时语言', () => {
    setRuntimeLocale('en');
    expect(translate('敏捷看板')).toBe('Agile Board');
    expect(translate('{count} 项任务阻塞', { count: 3 })).toBe('3 blocked tasks');
    setRuntimeLocale('zh');
    expect(translate('敏捷看板')).toBe('敏捷看板');
  });

  it('英文错误码有对应提示，中文保留服务端消息', () => {
    expect(localizeError('en', 'SECTION_REQUIRED', 400, '请选择所属科室。')).toBe('Please select a section.');
    expect(localizeError('en', 'SECTION_HAS_ACTIVE_USERS', 409, 'x')).toContain('active members');
    expect(localizeError('zh', 'SECTION_REQUIRED', 400, '请选择所属科室。')).toBe('请选择所属科室。');
    expect(localizeError('en', undefined, 403, 'fallback')).toBe('You do not have permission to perform this action.');
  });

  it('英文词典值均为非空字符串', () => {
    const entries = Object.entries(enMessages);
    expect(entries.length).toBeGreaterThan(300);
    for (const [key, value] of entries) {
      expect(value.trim(), key).not.toBe('');
    }
  });
});
