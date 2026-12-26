import { useEffect, useRef } from 'react';

/**
 * 全屏编辑辅助：进入全屏时锁定页面滚动，并在捕获阶段拦截 Esc 退出全屏，
 * 阻止事件冒泡到外层 Modal（避免按 Esc 时把正在填写的弹窗一并关闭）。
 */
export function useFullscreenEscape(expanded: boolean, onExit: () => void): void {
  const onExitRef = useRef(onExit);
  onExitRef.current = onExit;

  useEffect(() => {
    if (!expanded) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      onExitRef.current();
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      document.body.style.overflow = previousOverflow;
    };
  }, [expanded]);
}
