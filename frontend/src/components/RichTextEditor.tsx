import { useCallback, useEffect, useRef, useState, type ClipboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  Baseline,
  Bold,
  Check,
  Heading3,
  Highlighter,
  Italic,
  Link2,
  List as ListIcon,
  ListOrdered,
  Maximize2,
  Minimize2,
  Quote,
  Redo2,
  RemoveFormatting,
  Strikethrough,
  Underline,
  Undo2,
  X,
} from 'lucide-react';
import { useFullscreenEscape } from '../lib/fullscreen';
import {
  escapeHtml,
  FONT_SIZE_OPTIONS,
  isEmptyRichText,
  normalizeLinkUrl,
  richTextForEditor,
  sanitizeInlineStyle,
} from '../lib/richText';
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

const FONT_FAMILY_CHOICES: { value: string; label: string }[] = [
  { value: 'Microsoft YaHei', label: '微软雅黑' },
  { value: 'SimSun', label: '宋体' },
  { value: 'SimHei', label: '黑体' },
  { value: 'KaiTi', label: '楷体' },
  { value: 'FangSong', label: '仿宋' },
  { value: 'Arial', label: 'Arial' },
  { value: 'Georgia', label: 'Georgia' },
  { value: 'Times New Roman', label: 'Times New Roman' },
  { value: 'Verdana', label: 'Verdana' },
  { value: 'Courier New', label: 'Courier New' },
];

const LEGACY_FONT_SIZE_PX: Record<string, number> = {
  '1': 10, '2': 13, '3': 16, '4': 18, '5': 24, '6': 32, '7': 48,
};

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

/**
 * 轻量富文本编辑器：基于 contentEditable + 常用排版命令，支持字体、字号、字体颜色与文本背景色，
 * 输出经白名单净化的 HTML（粘贴仅保留纯文本）；右下角可全屏放大 / 缩小回原位。
 */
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
  const lastFontSizePxRef = useRef<number | undefined>(undefined);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [fontFamily, setFontFamily] = useState('');
  const [fontSize, setFontSize] = useState('');
  const [textColor, setTextColor] = useState('#c0392b');
  const [highlightColor, setHighlightColor] = useState('#fff59d');
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const incoming = richTextForEditor(value);
    // 全屏切换会通过 Portal 重新挂载编辑区，此时需强制回填当前值；常规输入不覆盖 DOM 以免丢失光标。
    if (value !== lastEmittedRef.current || editor.innerHTML === '') {
      if (editor.innerHTML !== incoming) editor.innerHTML = incoming;
      lastEmittedRef.current = value;
    }
  }, [value, expanded]);

  useEffect(() => {
    if (disabled) {
      setLinkOpen(false);
      setExpanded(false);
    }
  }, [disabled]);

  const exitFullscreen = useCallback(() => {
    lastEmittedRef.current = null;
    savedRangeRef.current = null;
    setExpanded(false);
    window.setTimeout(() => editorRef.current?.focus(), 0);
  }, []);
  useFullscreenEscape(expanded, exitFullscreen);

  const emitChange = () => {
    const editor = editorRef.current;
    if (!editor) return;
    const html = editor.innerHTML;
    lastEmittedRef.current = html;
    onChange(html);
  };

  const saveSelection = () => {
    const editor = editorRef.current;
    const selection = window.getSelection();
    if (!editor || !selection || selection.rangeCount === 0) return;
    const range = selection.getRangeAt(0);
    if (editor.contains(range.commonAncestorContainer)) {
      savedRangeRef.current = range.cloneRange();
    }
  };

  const restoreSelection = () => {
    const editor = editorRef.current;
    const selection = window.getSelection();
    if (!editor) return;
    editor.focus();
    const range = savedRangeRef.current;
    if (!range || !selection || !editor.contains(range.commonAncestorContainer)) return;
    selection.removeAllRanges();
    selection.addRange(range);
  };

  /** 将 execCommand 生成的旧式 <font> 标签转换为受控内联样式的 <span>（保留选区）。 */
  const convertFontTags = (chosenPx?: number) => {
    const editor = editorRef.current;
    if (!editor) return;
    const fonts = Array.from(editor.querySelectorAll('font'));
    if (fonts.length === 0) return;
    for (const font of fonts) {
      let styleText = font.getAttribute('style') ?? '';
      const color = font.getAttribute('color');
      if (color) styleText += `; color: ${color}`;
      const face = font.getAttribute('face');
      if (face) styleText += `; font-family: ${face}`;
      const size = font.getAttribute('size');
      if (size) {
        const key = size.trim();
        const px = key === '7' && chosenPx ? chosenPx : LEGACY_FONT_SIZE_PX[key];
        if (px) styleText += `; font-size: ${px}px`;
      }
      const safeStyle = sanitizeInlineStyle(styleText);
      const span = document.createElement('span');
      if (safeStyle) span.setAttribute('style', safeStyle);
      while (font.firstChild) span.appendChild(font.firstChild);
      font.replaceWith(span);
    }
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
    saveSelection();
    emitChange();
  };

  const applyStyleCommand = (command: string, commandValue: string, sizePx?: number) => {
    if (disabled) return;
    const editor = editorRef.current;
    if (!editor) return;
    restoreSelection();
    try {
      document.execCommand('styleWithCSS', false, 'false');
    } catch {
      // ignore
    }
    // execCommand 会同步触发 input 事件，需先记录本次字号，便于 <font size="7"> 即时转换为目标像素字号。
    if (sizePx) lastFontSizePxRef.current = sizePx;
    let applied = false;
    try {
      applied = document.execCommand(command, false, commandValue);
    } catch {
      applied = false;
    }
    if (!applied && command === 'hiliteColor') {
      try {
        document.execCommand('backColor', false, commandValue);
      } catch {
        // ignore
      }
    }
    convertFontTags(sizePx);
    saveSelection();
    emitChange();
  };

  const handleInput = () => {
    const editor = editorRef.current;
    if (editor && editor.querySelector('font')) {
      convertFontTags(lastFontSizePxRef.current);
    }
    emitChange();
  };

  const handlePaste = (event: ClipboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    event.preventDefault();
    const text = event.clipboardData.getData('text/plain');
    document.execCommand('insertText', false, text);
    emitChange();
  };

  const openLinkBar = () => {
    if (disabled) return;
    saveSelection();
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

  const toggleExpanded = () => {
    // 切换全屏时编辑区会经由 Portal 迁移到 body（避免被弹窗 overflow / transform 裁切），
    // 清空 lastEmittedRef 让挂载后的 effect 重新按当前值渲染内容。
    lastEmittedRef.current = null;
    savedRangeRef.current = null;
    setExpanded((current) => !current);
    window.setTimeout(() => editorRef.current?.focus(), 0);
  };

  const empty = isEmptyRichText(value);
  const expandLabel = expanded ? t('缩小回原位') : t('全屏放大');

  const editorNode = (
    <div className={`rich-editor ${disabled ? 'is-disabled' : ''} ${expanded ? 'is-expanded' : ''}`.trim()}>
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
        <select
          className="rich-editor-select"
          aria-label={t('字体')}
          title={t('字体')}
          value={fontFamily}
          disabled={disabled}
          onMouseDown={saveSelection}
          onChange={(event) => {
            const next = event.target.value;
            setFontFamily(next);
            if (next) applyStyleCommand('fontName', next);
          }}
        >
          <option value="">{t('字体')}</option>
          {FONT_FAMILY_CHOICES.map((item) => (
            <option key={item.value} value={item.value}>
              {t(item.label)}
            </option>
          ))}
        </select>
        <select
          className="rich-editor-select rich-editor-size-select"
          aria-label={t('字号')}
          title={t('字号')}
          value={fontSize}
          disabled={disabled}
          onMouseDown={saveSelection}
          onChange={(event) => {
            const next = event.target.value;
            setFontSize(next);
            if (!next) return;
            applyStyleCommand('fontSize', '7', Number(next));
          }}
        >
          <option value="">{t('字号')}</option>
          {FONT_SIZE_OPTIONS.map((size) => (
            <option key={size} value={String(size)}>
              {size}px
            </option>
          ))}
        </select>
        <label className="rich-editor-color" title={t('字体颜色')} onMouseDown={saveSelection}>
          <Baseline size={15} aria-hidden="true" />
          <span className="rich-editor-color-bar" style={{ background: textColor }} aria-hidden="true" />
          <input
            type="color"
            className="rich-editor-color-input"
            value={textColor}
            disabled={disabled}
            aria-label={t('字体颜色')}
            onChange={(event) => {
              const next = event.target.value;
              setTextColor(next);
              applyStyleCommand('foreColor', next);
            }}
          />
        </label>
        <label className="rich-editor-color" title={t('文本背景色')} onMouseDown={saveSelection}>
          <Highlighter size={15} aria-hidden="true" />
          <span className="rich-editor-color-bar" style={{ background: highlightColor }} aria-hidden="true" />
          <input
            type="color"
            className="rich-editor-color-input"
            value={highlightColor}
            disabled={disabled}
            aria-label={t('文本背景色')}
            onChange={(event) => {
              const next = event.target.value;
              setHighlightColor(next);
              applyStyleCommand('hiliteColor', next);
            }}
          />
        </label>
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
                event.stopPropagation();
                event.nativeEvent.stopImmediatePropagation();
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
        style={expanded ? undefined : { minHeight }}
        onInput={handleInput}
        onPaste={handlePaste}
        onMouseUp={saveSelection}
        onKeyUp={saveSelection}
      />
      <button
        type="button"
        className="rich-editor-expand-btn"
        title={expandLabel}
        aria-label={expandLabel}
        aria-pressed={expanded}
        onClick={toggleExpanded}
      >
        {expanded ? <Minimize2 size={14} aria-hidden="true" /> : <Maximize2 size={14} aria-hidden="true" />}
      </button>
    </div>
  );

  return expanded && typeof document !== 'undefined' ? createPortal(editorNode, document.body) : editorNode;
}
