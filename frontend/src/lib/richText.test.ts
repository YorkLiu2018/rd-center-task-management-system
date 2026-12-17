import { describe, expect, it } from 'vitest';
import {
  isEmptyRichText,
  normalizeLinkUrl,
  normalizeRichText,
  richTextToHtml,
  richTextToPlain,
  sanitizeRichText,
} from './richText';
import { APP_VERSION } from './version';

describe('富文本净化与兼容', () => {
  it('移除脚本、事件属性与危险协议，保留安全排版与链接', () => {
    const clean = sanitizeRichText(
      '<h3>标题</h3><p onclick="alert(1)"><strong>重点</strong><em>斜体</em>' +
        '<script>alert(2)</script><a href="javascript:alert(3)">坏链接</a>' +
        '<a href="https://example.com" onmouseover="x()">好链接</a></p>' +
        '<img src=x onerror="alert(4)"><iframe src="https://evil"></iframe>',
    );
    expect(clean).toContain('<h3>标题</h3>');
    expect(clean).toContain('<strong>重点</strong>');
    expect(clean).toContain('<em>斜体</em>');
    expect(clean).toContain('href="https://example.com"');
    expect(clean).toContain('target="_blank"');
    expect(clean).toContain('rel="noopener noreferrer"');
    expect(clean).toContain('坏链接');
    expect(clean).not.toMatch(/script|onclick|onmouseover|onerror|javascript:|iframe|<img/i);
  });

  it('兼容历史纯文本记录：转义 HTML 并保留换行', () => {
    const html = richTextToHtml('第一行\n第二行 1 < 2 & 3 > 2');
    expect(html).toBe('第一行<br>第二行 1 &lt; 2 &amp; 3 &gt; 2');
    expect(richTextToPlain('<h3>标题</h3><p>第一行<br>第二行</p>')).toBe('标题 第一行 第二行');
  });

  it('空内容规范化与判断', () => {
    expect(isEmptyRichText('')).toBe(true);
    expect(isEmptyRichText('<p><br></p>')).toBe(true);
    expect(isEmptyRichText('<p>&nbsp;</p><script>x</script>')).toBe(true);
    expect(isEmptyRichText('<p>有内容</p>')).toBe(false);
    expect(normalizeRichText('<p><br></p>')).toBeNull();
    expect(normalizeRichText('<p>保留</p>')).toBe('<p>保留</p>');
    expect(normalizeRichText('纯文本')).toBe('纯文本');
  });

  it('链接地址规范化只允许安全协议', () => {
    expect(normalizeLinkUrl('https://example.com/a')).toBe('https://example.com/a');
    expect(normalizeLinkUrl('mailto:a@b.com')).toBe('mailto:a@b.com');
    expect(normalizeLinkUrl('example.com')).toBe('https://example.com');
    expect(normalizeLinkUrl('a@b.com')).toBe('mailto:a@b.com');
    expect(normalizeLinkUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeLinkUrl('data:text/html,x')).toBeNull();
    expect(normalizeLinkUrl('')).toBeNull();
  });

  it('版本号由仓库 VERSION 注入且格式有效', () => {
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    expect(APP_VERSION).not.toBe('0.0.0');
  });
});
