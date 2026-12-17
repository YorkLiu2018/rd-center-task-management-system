const ALLOWED_TAGS = new Set([
  'P', 'BR', 'DIV', 'STRONG', 'B', 'EM', 'I', 'U', 'S', 'STRIKE', 'DEL',
  'H1', 'H2', 'H3', 'H4', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'A', 'CODE', 'PRE', 'HR',
]);

const DROP_WITH_CONTENT = new Set([
  'SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'FORM', 'INPUT', 'TEXTAREA', 'SELECT', 'BUTTON',
  'SVG', 'MATH', 'TEMPLATE', 'NOSCRIPT', 'LINK', 'META', 'IMG', 'VIDEO', 'AUDIO', 'SOURCE', 'CANVAS',
]);

const HTML_PATTERN = /<\/?[a-z][a-z0-9]*(?:\s[^<>]*?)?\/?>/i;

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

/** 仅允许常见排版标签与 http/https/mailto 链接；其余标签剥离，危险标签连同内容丢弃。 */
function cleanNode(node: Node, doc: Document): Node | null {
  if (node.nodeType === Node.TEXT_NODE) return doc.createTextNode(node.textContent ?? '');
  if (node.nodeType !== Node.ELEMENT_NODE) return null;
  const element = node as Element;
  const tag = element.tagName.toUpperCase();
  if (DROP_WITH_CONTENT.has(tag)) return null;

  if (!ALLOWED_TAGS.has(tag)) {
    const fragment = doc.createDocumentFragment();
    for (const child of Array.from(element.childNodes)) {
      const cleaned = cleanNode(child, doc);
      if (cleaned) fragment.appendChild(cleaned);
    }
    return fragment;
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
    return anchor;
  }

  const out = doc.createElement(tag.toLowerCase());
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
