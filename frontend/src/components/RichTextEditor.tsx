import { useEffect, useRef, useState, type ClipboardEvent, type ReactNode } from 'react';
import {
  Bold,
  Check,
  Heading3,
  Italic,
  Link2,
  List as ListIcon,
  ListOrdered,
  Quote,
  Redo2,
  RemoveFormatting,
  Strikethrough,
  Underline,
  Undo2,
  X,
} from 'lucide-react';
import { escapeHtml, isEmptyRichText, normalizeLinkUrl, richTextForEditor } from '../lib/richText';
import { useI18n } from '../preferences/PreferencesContext';

interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  minHeight?: number;
  disabled?: boolean;
}

interface ToolButtonProps {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  children: ReactNode;
}

function ToolButton({ label, onClick, disabled, active, children }: ToolButtonProps) {
  return (
    <button
      type="button"
      className={`rich-editor-tool ${active ? 'is-active' : ''}`.trim()}
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/** 轻量富文本编辑器：基于 contentEditable + 常用排版命令，输出经白名单净化的 HTML（粘贴仅保留纯文本）。 */
export function RichTextEditor({
  value,
  onChange,
  placeholder,
  ariaLabel,
  minHeight = 120,
  disabled = false,
}: RichTextEditorProps) {
  const { t } = useI18n();
  const editorRef = useRef<HTMLDivElement>(null);
  const lastEmittedRef = useRef<string | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (value === lastEmittedRef.current) return;
    const incoming = richTextForEditor(value);
    if (editor.innerHTML !== incoming) editor.innerHTML = incoming;
    lastEmittedRef.current = value;
  }, [value]);

  useEffect(() => {
    if (disabled) setLinkOpen(false);
  }, [disabled]);

  const emitChange = () => {
    const editor = editorRef.current;
    if (!editor) return;
    const html = editor.innerHTML;
    lastEmittedRef.current = html;
    onChange(html);
  };

  const runCommand = (command: string, commandValue?: string) => {
    if (disabled) return;
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus();
    try {
      document.execCommand('styleWithCSS', false, 'false');
    } catch {
      // 某些浏览器不支持 styleWithCSS，忽略即可。
    }
    if (commandValue !== undefined) document.execCommand(command, false, commandValue);
    else document.execCommand(command);
    emitChange();
  };

  const handleInput = () => emitChange();

  const handlePaste = (event: ClipboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    event.preventDefault();
    const text = event.clipboardData.getData('text/plain');
    document.execCommand('insertText', false, text);
    emitChange();
  };

  const openLinkBar = () => {
    if (disabled) return;
    const editor = editorRef.current;
    const selection = window.getSelection();
    if (editor && selection && selection.rangeCount > 0) {
      const range = selection.getRangeAt(0);
      if (editor.contains(range.commonAncestorContainer)) {
        savedRangeRef.current = range.cloneRange();
      }
    }
    setLinkUrl('');
    setLinkOpen(true);
  };

  const applyLink = () => {
    const editor = editorRef.current;
    const url = normalizeLinkUrl(linkUrl);
    if (!editor || !url) {
      setLinkOpen(false);
      return;
    }
    editor.focus();
    const selection = window.getSelection();
    if (savedRangeRef.current && selection) {
      selection.removeAllRanges();
      selection.addRange(savedRangeRef.current);
    }
    try {
      document.execCommand('styleWithCSS', false, 'false');
    } catch {
      // ignore
    }
    if (selection && !selection.isCollapsed) {
      document.execCommand('createLink', false, url);
    } else {
      document.execCommand(
        'insertHTML',
        false,
        `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(linkUrl.trim())}</a>`,
      );
    }
    emitChange();
    setLinkOpen(false);
    setLinkUrl('');
  };

  const empty = isEmptyRichText(value);

  return (
    <div className={`rich-editor ${disabled ? 'is-disabled' : ''}`.trim()}>
      <div className="rich-editor-toolbar" role="toolbar" aria-label={t('富文本工具栏')}>
        <ToolButton label={t('加粗')} disabled={disabled} onClick={() => runCommand('bold')}>
          <Bold size={15} aria-hidden="true" />
        </ToolButton>
        <ToolButton label={t('斜体')} disabled={disabled} onClick={() => runCommand('italic')}>
          <Italic size={15} aria-hidden="true" />
        </ToolButton>
        <ToolButton label={t('下划线')} disabled={disabled} onClick={() => runCommand('underline')}>
          <Underline size={15} aria-hidden="true" />
        </ToolButton>
        <ToolButton label={t('删除线')} disabled={disabled} onClick={() => runCommand('strikeThrough')}>
          <Strikethrough size={15} aria-hidden="true" />
        </ToolButton>
        <span className="rich-editor-sep" aria-hidden="true" />
        <ToolButton label={t('标题')} disabled={disabled} onClick={() => runCommand('formatBlock', 'h3')}>
          <Heading3 size={15} aria-hidden="true" />
        </ToolButton>
        <ToolButton label={t('无序列表')} disabled={disabled} onClick={() => runCommand('insertUnorderedList')}>
          <ListIcon size={15} aria-hidden="true" />
        </ToolButton>
        <ToolButton label={t('有序列表')} disabled={disabled} onClick={() => runCommand('insertOrderedList')}>
          <ListOrdered size={15} aria-hidden="true" />
        </ToolButton>
        <ToolButton label={t('引用')} disabled={disabled} onClick={() => runCommand('formatBlock', 'blockquote')}>
          <Quote size={15} aria-hidden="true" />
        </ToolButton>
        <span className="rich-editor-sep" aria-hidden="true" />
        <ToolButton label={t('插入链接')} disabled={disabled} active={linkOpen} onClick={openLinkBar}>
          <Link2 size={15} aria-hidden="true" />
        </ToolButton>
        <ToolButton label={t('清除格式')} disabled={disabled} onClick={() => runCommand('removeFormat')}>
          <RemoveFormatting size={15} aria-hidden="true" />
        </ToolButton>
        <span className="rich-editor-sep" aria-hidden="true" />
        <ToolButton label={t('撤销')} disabled={disabled} onClick={() => runCommand('undo')}>
          <Undo2 size={15} aria-hidden="true" />
        </ToolButton>
        <ToolButton label={t('重做')} disabled={disabled} onClick={() => runCommand('redo')}>
          <Redo2 size={15} aria-hidden="true" />
        </ToolButton>
      </div>
      {linkOpen && !disabled && (
        <div className="rich-editor-linkbar">
          <input
            className="input rich-editor-link-input"
            value={linkUrl}
            onChange={(event) => setLinkUrl(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                applyLink();
              } else if (event.key === 'Escape') {
                event.preventDefault();
                setLinkOpen(false);
              }
            }}
            placeholder={t('输入链接地址（https://… 或 mailto:…）')}
            aria-label={t('链接地址')}
            autoFocus
          />
          <button type="button" className="btn btn-primary btn-sm" onClick={applyLink}>
            <Check size={14} aria-hidden="true" />
            <span>{t('确定')}</span>
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              setLinkOpen(false);
              setLinkUrl('');
            }}
          >
            <X size={14} aria-hidden="true" />
            <span>{t('取消')}</span>
          </button>
        </div>
      )}
      <div
        ref={editorRef}
        className={`rich-editor-content ${empty ? 'is-empty' : ''}`.trim()}
        contentEditable={!disabled}
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={ariaLabel ?? placeholder ?? t('富文本编辑器')}
        data-placeholder={placeholder ?? ''}
        style={{ minHeight }}
        onInput={handleInput}
        onPaste={handlePaste}
      />
    </div>
  );
}
