import { useMemo } from 'react';
import { richTextToHtml } from '../lib/richText';

interface RichTextViewProps {
  html: string | null | undefined;
  className?: string;
}

/** 只读富文本展示：兼容历史纯文本（保留换行），渲染前按白名单净化，避免 XSS。 */
export function RichTextView({ html, className = '' }: RichTextViewProps) {
  const clean = useMemo(() => richTextToHtml(html), [html]);
  if (!clean) return null;
  return (
    <div
      className={`rich-text-content ${className}`.trim()}
      dangerouslySetInnerHTML={{ __html: clean }}
    />
  );
}
