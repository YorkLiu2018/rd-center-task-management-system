import { forwardRef, useCallback, useRef, useState, type TextareaHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { Maximize2, Minimize2 } from 'lucide-react';
import { useFullscreenEscape } from '../lib/fullscreen';
import { useI18n } from '../preferences/PreferencesContext';

interface ExpandableTextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  wrapperClassName?: string;
}

/** 多行文本框 + 右下角全屏放大 / 缩小回原位按钮（Esc 仅退出全屏，不关闭外层弹窗）。 */
export const ExpandableTextarea = forwardRef<HTMLTextAreaElement, ExpandableTextareaProps>(
  function ExpandableTextarea({ wrapperClassName = '', className = '', ...rest }, ref) {
    const { t } = useI18n();
    const innerRef = useRef<HTMLTextAreaElement | null>(null);
    const selectionRef = useRef<[number, number] | null>(null);
    const [expanded, setExpanded] = useState(false);

    const setRefs = useCallback(
      (node: HTMLTextAreaElement | null) => {
        innerRef.current = node;
        if (typeof ref === 'function') ref(node);
        else if (ref) ref.current = node;
      },
      [ref],
    );

    const exitFullscreen = useCallback(() => setExpanded(false), []);
    useFullscreenEscape(expanded, exitFullscreen);

    const toggle = () => {
      const current = innerRef.current;
      if (current) {
        selectionRef.current = [current.selectionStart ?? current.value.length, current.selectionEnd ?? current.value.length];
      }
      setExpanded((value) => !value);
      window.setTimeout(() => {
        const next = innerRef.current;
        if (!next) return;
        next.focus();
        const selection = selectionRef.current;
        if (selection) {
          try {
            next.setSelectionRange(selection[0], selection[1]);
          } catch {
            // 忽略选区恢复失败（例如浏览器不支持）
          }
        }
      }, 0);
    };

    const label = expanded ? t('缩小回原位') : t('全屏放大');

    const fieldNode = (
      <div className={`expandable-field ${expanded ? 'is-expanded' : ''} ${wrapperClassName}`.trim()}>
        <textarea
          ref={setRefs}
          {...rest}
          className={`${className} ${expanded ? 'expandable-field-input' : ''}`.trim()}
        />
        <button
          type="button"
          className="expandable-field-btn"
          title={label}
          aria-label={label}
          aria-pressed={expanded}
          onClick={toggle}
        >
          {expanded ? <Minimize2 size={13} aria-hidden="true" /> : <Maximize2 size={13} aria-hidden="true" />}
        </button>
      </div>
    );

    // 全屏时通过 Portal 挂到 body，避免被弹窗的 overflow / transform 裁切或限制尺寸。
    return expanded && typeof document !== 'undefined' ? createPortal(fieldNode, document.body) : fieldNode;
  },
);
