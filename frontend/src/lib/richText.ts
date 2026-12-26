const ALLOWED_TAGS = new Set([
  'P', 'BR', 'DIV', 'STRONG', 'B', 'EM', 'I', 'U', 'S', 'STRIKE', 'DEL',
  'H1', 'H2', 'H3', 'H4', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'A', 'CODE', 'PRE', 'HR', 'SPAN',
]);

const DROP_WITH_CONTENT = new Set([
  'SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'FORM', 'INPUT', 'TEXTAREA', 'SELECT', 'BUTTON',
  'SVG', 'MATH', 'TEMPLATE', 'NOSCRIPT', 'LINK', 'META', 'IMG', 'VIDEO', 'AUDIO', 'SOURCE', 'CANVAS',
]);

const HTML_PATTERN = /<\/?[a-z][a-z0-9]*(?:\s[^<>]*?)?\/?>/i;

/** 受控内联样式白名单：字体、字号、字体颜色、文本背景色（与后端 RichTextSanitizer 保持一致）。 */
export const STYLE_ORDER = ['color', 'background-color', 'font-size', 'font-family'] as const;

export const ALLOWED_FONT_FAMILIES = [
  'Microsoft YaHei',
  'SimSun',
  'SimHei',
  'KaiTi',
  'FangSong',
  'Arial',
  'Georgia',
  'Times New Roman',
  'Verdana',
  'Tahoma',
  'Courier New',
  'Consolas',
  'sans-serif',
  'serif',
  'monospace',
] as const;

const FONT_FAMILY_ALIASES: Record<string, string> = (() => {
  const map: Record<string, string> = {};
  for (const name of ALLOWED_FONT_FAMILIES) map[name.toLowerCase()] = name;
  map['微软雅黑'] = 'Microsoft YaHei';
  map['宋体'] = 'SimSun';
  map['黑体'] = 'SimHei';
  map['楷体'] = 'KaiTi';
  map['仿宋'] = 'FangSong';
  return map;
})();

export const FONT_SIZE_OPTIONS = [12, 14, 16, 18, 20, 24, 28, 32, 36, 48] as const;

const LEGACY_FONT_SIZES: Record<string, number> = {
  '1': 10, '2': 13, '3': 16, '4': 18, '5': 24, '6': 32, '7': 48,
};

function sanitizeColorValue(raw: string): string | null {
  const value = raw.trim();
  if (/^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(value)) return value.toLowerCase();
  const rgb = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i.exec(value);
  if (rgb) {
    const channels = [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
    if (channels.every((n) => n >= 0 && n <= 255)) return `rgb(${channels[0]}, ${channels[1]}, ${channels[2]})`;
  }
  return null;
}

function sanitizeFontSizeValue(raw: string): string | null {
  const match = /^(\d{1,2})px$/i.exec(raw.trim());
  if (!match) return null;
  const px = Number(match[1]);
  return px >= 8 && px <= 72 ? `${px}px` : null;
}

function sanitizeFontFamilyValue(raw: string): string | null {
  const cleaned = raw.trim().replace(/^['"]+|['"]+$/g, '').trim().toLowerCase();
  return FONT_FAMILY_ALIASES[cleaned] ?? null;
}

function parseStyleDeclarations(styleText: string | null | undefined, target: Record<string, string>): void {
  if (!styleText) return;
  for (const part of styleText.split(';')) {
    const idx = part.indexOf(':');
    if (idx < 0) continue;
    const prop = part.slice(0, idx).trim().toLowerCase();
    if (!(STYLE_ORDER as readonly string[]).includes(prop) || target[prop]) continue;
    const raw = part.slice(idx + 1);
    const value =
      prop === 'color' || prop === 'background-color'
        ? sanitizeColorValue(raw)
        : prop === 'font-size'
          ? sanitizeFontSizeValue(raw)
          : sanitizeFontFamilyValue(raw);
    if (value) target[prop] = value;
  }
}

function serializeStyle(decls: Record<string, string>): string {
  return STYLE_ORDER.filter((prop) => decls[prop])
    .map((prop) => `${prop}: ${decls[prop]}`)
    .join('; ');
}

/** 过滤内联样式：仅保留受控的字体、字号、字体颜色与背景色声明，其余（定位 / 背景图 / 动画等）全部丢弃。 */
export function sanitizeInlineStyle(styleText: string | null | undefined): string {
  const decls: Record<string, string> = {};
  parseStyleDeclarations(styleText, decls);
  return serializeStyle(decls);
}

function cleanChildren(element: Element, doc: Document): DocumentFragment {
  const fragment = doc.createDocumentFragment();
  for (const child of Array.from(element.childNodes)) {
    const cleaned = cleanNode(child, doc);
    if (cleaned) fragment.appendChild(cleaned);
  }
  return fragment;
}

function cleanFontElement(element: Element, doc: Document): Node | null {
  const decls: Record<string, string> = {};
  parseStyleDeclarations(element.getAttribute('style'), decls);
  const colorAttr = element.getAttribute('color');
  if (colorAttr && !decls.color) {
    const color = sanitizeColorValue(colorAttr);
    if (color) decls.color = color;
  }
  const faceAttr = element.getAttribute('face');
  if (faceAttr && !decls['font-family']) {
    const family = sanitizeFontFamilyValue(faceAttr);
    if (family) decls['font-family'] = family;
  }
  const sizeAttr = element.getAttribute('size');
  if (sizeAttr && !decls['font-size']) {
    const px = LEGACY_FONT_SIZES[sizeAttr.trim().toLowerCase()];
    if (px) decls['font-size'] = `${px}px`;
  }
  const style = serializeStyle(decls);
  const children = cleanChildren(element, doc);
  if (!style) return children;
  const span = doc.createElement('span');
  span.setAttribute('style', style);
  span.appendChild(children);
  return span;
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function looksLikeHtml(value: string): boolean {
  return HTML_PATTERN.test(value);
}

/** 仅允许常见排版标签、受控内联样式与 http/https/mailto 链接；其余标签剥离，危险标签连同内容丢弃。 */
function cleanNode(node: Node, doc: Document): Node | null {
  if (node.nodeType === Node.TEXT_NODE) return doc.createTextNode(node.textContent ?? '');
  if (node.nodeType !== Node.ELEMENT_NODE) return null;
  const element = node as Element;
  const tag = element.tagName.toUpperCase();
  if (DROP_WITH_CONTENT.has(tag)) return null;
  if (tag === 'FONT') return cleanFontElement(element, doc);

  if (!ALLOWED_TAGS.has(tag)) {
    return cleanChildren(element, doc);
  }

  if (tag === 'A') {
    const href = (element.getAttribute('href') ?? '').trim();
    const safe = /^(https?:\/\/|mailto:)/i.test(href);
    const anchor = doc.createElement('a');
    const fragment = doc.createDocumentFragment();
    for (const child of Array.from(element.childNodes)) {
      const cleaned = cleanNode(child, doc);
      if (cleaned) anchor.appendChild(cleaned);
    }
    if (!safe) {
      while (anchor.firstChild) fragment.appendChild(anchor.firstChild);
      return fragment;
    }
    anchor.setAttribute('href', href);
    anchor.setAttribute('target', '_blank');
    anchor.setAttribute('rel', 'noopener noreferrer');
    const style = sanitizeInlineStyle(element.getAttribute('style'));
    if (style) anchor.setAttribute('style', style);
    return anchor;
  }

  const style = sanitizeInlineStyle(element.getAttribute('style'));
  if (tag === 'SPAN' && !style) return cleanChildren(element, doc);
  const out = doc.createElement(tag.toLowerCase());
  if (style) out.setAttribute('style', style);
  for (const child of Array.from(element.childNodes)) {
    const cleaned = cleanNode(child, doc);
    if (cleaned) out.appendChild(cleaned);
  }
  return out;
}

function parseSanitized(html: string): HTMLElement | null {
  if (typeof DOMParser === 'undefined') return null;
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const doc = document.implementation.createHTMLDocument('');
  const container = doc.createElement('div');
  for (const child of Array.from(parsed.body.childNodes)) {
    const cleaned = cleanNode(child, doc);
    if (cleaned) container.appendChild(cleaned);
  }
  return container;
}

/** 将任意输入净化成安全 HTML：纯文本会转义并保留换行。 */
export function sanitizeRichText(value: string): string {
  if (!value) return '';
  if (!looksLikeHtml(value)) {
    return escapeHtml(value).replace(/\r\n|\r|\n/g, '<br>');
  }
  const container = parseSanitized(value);
  return container ? container.innerHTML : escapeHtml(value);
}

/** 展示 / 编辑用 HTML：兼容历史纯文本记录（转义并保留换行）与新富文本记录（白名单净化）。 */
export function richTextToHtml(value: string | null | undefined): string {
  if (!value) return '';
  return sanitizeRichText(value);
}

export function richTextForEditor(value: string | null | undefined): string {
  if (!value) return '';
  return sanitizeRichText(value);
}

const BLOCK_TAGS = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'HR']);

function collectPlainText(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
  if (node.nodeType !== Node.ELEMENT_NODE) return '';
  const element = node as Element;
  const tag = element.tagName.toUpperCase();
  if (tag === 'BR') return ' ';
  const inner = Array.from(element.childNodes).map(collectPlainText).join('');
  return BLOCK_TAGS.has(tag) ? ` ${inner} ` : inner;
}

export function richTextToPlain(value: string | null | undefined): string {
  if (!value) return '';
  if (!looksLikeHtml(value)) return value.replace(/\s+/g, ' ').trim();
  const container = parseSanitized(value);
  if (!container) return value.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return Array.from(container.childNodes)
    .map(collectPlainText)
    .join(' ')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isEmptyRichText(value: string | null | undefined): boolean {
  if (!value) return true;
  if (!looksLikeHtml(value)) return !value.replace(/\u00a0/g, ' ').trim();
  const container = parseSanitized(value);
  if (!container) return !value.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();
  return !(container.textContent ?? '').replace(/\u00a0/g, ' ').trim();
}

/** 保存前规范化：仅含空标签的内容保存为 null；合法内容返回净化后的 HTML。 */
export function normalizeRichText(value: string | null | undefined): string | null {
  if (!value) return null;
  const clean = sanitizeRichText(value);
  return isEmptyRichText(clean) ? null : clean;
}

export function normalizeLinkUrl(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  if (/^(https?:\/\/|mailto:)/i.test(value)) return value;
  if (/^(javascript|vbscript|data):/i.test(value)) return null;
  if (value.startsWith('//')) return null;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return `mailto:${value}`;
  return `https://${value}`;
}
