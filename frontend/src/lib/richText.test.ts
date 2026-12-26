import { describe, expect, it } from 'vitest';
import {
  isEmptyRichText,
  normalizeLinkUrl,
  normalizeRichText,
  richTextToHtml,
  richTextToPlain,
  sanitizeInlineStyle,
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

  it('内联样式仅保留受控的字体、字号、字体颜色与背景色', () => {
    const clean = sanitizeRichText(
      '<p style="color: #ff0000; background-color: rgb(255, 255, 0); font-size: 18px; font-family: Microsoft YaHei; ' +
        'position: fixed; background-image: url(javascript:alert(1)); width: 9999px; text-align: center">' +
        '<span style="color:#00aa00;font-size:24px;font-family:Georgia">彩色文字</span>' +
        '<span style="color:red;font-size:99px;font-family:EvilFont">非法值</span>' +
        '<span onclick="alert(1)">无样式</span><script>alert(2)</script></p>',
    );
    expect(clean).toContain('color: #ff0000');
    expect(clean).toContain('background-color: rgb(255, 255, 0)');
    expect(clean).toContain('font-size: 18px');
    expect(clean).toContain('font-family: Microsoft YaHei');
    expect(clean).toContain('color: #00aa00');
    expect(clean).toContain('font-size: 24px');
    expect(clean).toContain('font-family: Georgia');
    expect(clean).toContain('彩色文字');
    expect(clean).toContain('非法值');
    expect(clean).not.toMatch(/position|background-image|url\(|width|text-align|99px|EvilFont|onclick|script|font-family: red/i);
    expect(clean).not.toContain('style="color: red"');
  });

  it('旧式 <font> 标签转换为受控内联样式 span，并校验样式值边界', () => {
    const clean = sanitizeRichText(
      '<font color="#ff0000" face="宋体" size="5">旧标签</font><font size="9">非法字号</font>',
    );
    expect(clean).toContain('<span style="color: #ff0000; font-size: 24px; font-family: SimSun">旧标签</span>');
    expect(clean).toContain('非法字号');
    expect(clean).not.toContain('<font');
    expect(clean).not.toContain('font-size: 48px');

    expect(sanitizeInlineStyle('background-color: #ABCDEF; font-size: 72px')).toBe(
      'background-color: #abcdef; font-size: 72px',
    );
    expect(sanitizeInlineStyle('color: rgb(300, 0, 0); font-size: 73px; background-color: #12')).toBe('');
    expect(sanitizeInlineStyle('font-family: "Times New Roman"; color: rgba(0,0,0,0.5)')).toBe(
      'font-family: Times New Roman',
    );
  });
});
