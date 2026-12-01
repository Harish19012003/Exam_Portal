import { useEffect, useRef } from 'react';
import { useFeedback } from '../FeedbackProvider';

const TIP_ATTR = 'data-app-tooltip';
const SKIP_ATTR = 'data-native-title';

function tipText(el: Element): string | null {
  if (el.hasAttribute(SKIP_ATTR)) return null;
  const existing = el.getAttribute(TIP_ATTR);
  if (existing != null && existing !== '') return existing;
  const title = el.getAttribute('title');
  if (title == null || title === '') return null;
  // Promote to data attr so the browser never shows its native tip.
  el.setAttribute(TIP_ATTR, title);
  el.removeAttribute('title');
  return title;
}

function tipElementFrom(target: EventTarget | null): Element | null {
  if (!(target instanceof Element)) return null;
  const el = target.closest(`[${TIP_ATTR}], [title]`);
  if (!el || el.hasAttribute(SKIP_ATTR)) return null;
  // Ignore document <title> and SVG descriptive <title> children without a tip attr.
  if (el.tagName === 'TITLE' && !el.hasAttribute(TIP_ATTR) && !el.hasAttribute('title')) {
    return null;
  }
  return el;
}

/**
 * App-wide: any `title` / `data-app-tooltip` becomes our feedback tooltip
 * (tooltip.compact) instead of the browser's native tip.
 */
export function TooltipTitleBridge() {
  const { show, dismissTooltip } = useFeedback();
  const activeEl = useRef<Element | null>(null);

  useEffect(() => {
    const showFor = (el: Element, clientX: number, clientY: number) => {
      const message = tipText(el);
      if (!message) return;
      activeEl.current = el;
      show('tooltip.compact', { message, anchorX: clientX, anchorY: clientY });
    };

    const clear = () => {
      if (!activeEl.current) return;
      activeEl.current = null;
      dismissTooltip();
    };

    const onMouseOver = (e: MouseEvent) => {
      const next = tipElementFrom(e.target);
      const prev = tipElementFrom(e.relatedTarget);
      if (next === prev) return;
      if (prev && prev === activeEl.current) clear();
      if (next) showFor(next, e.clientX, e.clientY);
    };

    const onMouseMove = (e: MouseEvent) => {
      const el = activeEl.current;
      if (!el) return;
      const message = el.getAttribute(TIP_ATTR);
      if (!message) return;
      show('tooltip.compact', { message, anchorX: e.clientX, anchorY: e.clientY });
    };

    const onMouseOut = (e: MouseEvent) => {
      if (!activeEl.current) return;
      const next = tipElementFrom(e.relatedTarget);
      if (next === activeEl.current) return;
      // Leaving the tipped element (or going to a different one handled by mouseover).
      if (!next || next !== activeEl.current) clear();
    };

    const onFocusIn = (e: FocusEvent) => {
      const el = tipElementFrom(e.target);
      if (!el) return;
      const rect = el.getBoundingClientRect();
      showFor(el, rect.left + rect.width / 2, rect.bottom);
    };

    const onFocusOut = (e: FocusEvent) => {
      if (!activeEl.current) return;
      const next = tipElementFrom(e.relatedTarget);
      if (next === activeEl.current) return;
      clear();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') clear();
    };

    document.addEventListener('mouseover', onMouseOver, true);
    document.addEventListener('mousemove', onMouseMove, true);
    document.addEventListener('mouseout', onMouseOut, true);
    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('focusout', onFocusOut, true);
    document.addEventListener('keydown', onKeyDown, true);

    return () => {
      document.removeEventListener('mouseover', onMouseOver, true);
      document.removeEventListener('mousemove', onMouseMove, true);
      document.removeEventListener('mouseout', onMouseOut, true);
      document.removeEventListener('focusin', onFocusIn, true);
      document.removeEventListener('focusout', onFocusOut, true);
      document.removeEventListener('keydown', onKeyDown, true);
      activeEl.current = null;
      dismissTooltip();
    };
  }, [show, dismissTooltip]);

  return null;
}
