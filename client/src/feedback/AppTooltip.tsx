import {
  Children,
  cloneElement,
  isValidElement,
  type FocusEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { useFeedback } from './FeedbackProvider';
import type { FeedbackComponentName } from './registry';

export interface AppTooltipProps {
  /** Tip text. When empty, children render unchanged. */
  content?: string | null;
  /** Feedback preset — default compact chrome tip. */
  preset?: FeedbackComponentName;
  children: ReactNode;
}

/**
 * Explicit wrapper: strips native `title` and shows our feedback tooltip on hover/focus.
 * Prefer this for new UI; existing `title=` is covered by TooltipTitleBridge.
 */
export function AppTooltip({
  content,
  preset = 'tooltip.compact',
  children,
}: AppTooltipProps) {
  const { show, dismissTooltip } = useFeedback();
  const child = Children.only(children);

  if (!content || !isValidElement(child)) return <>{children}</>;

  const el = child as ReactElement<Record<string, unknown>>;

  const showAt = (e: MouseEvent | FocusEvent) => {
    let anchorX: number;
    let anchorY: number;
    if ('clientX' in e && typeof e.clientX === 'number' && e.clientX !== 0) {
      anchorX = e.clientX;
      anchorY = e.clientY;
    } else {
      const node = e.currentTarget as HTMLElement;
      const rect = node.getBoundingClientRect();
      anchorX = rect.left + rect.width / 2;
      anchorY = rect.bottom;
    }
    show(preset, { message: content, anchorX, anchorY });
  };

  const hide = () => dismissTooltip();

  return cloneElement(el, {
    title: undefined,
    'data-app-tooltip': content,
    'data-native-title': undefined,
    onMouseEnter: (e: MouseEvent) => {
      (el.props.onMouseEnter as ((ev: MouseEvent) => void) | undefined)?.(e);
      showAt(e);
    },
    onMouseMove: (e: MouseEvent) => {
      (el.props.onMouseMove as ((ev: MouseEvent) => void) | undefined)?.(e);
      showAt(e);
    },
    onMouseLeave: (e: MouseEvent) => {
      (el.props.onMouseLeave as ((ev: MouseEvent) => void) | undefined)?.(e);
      hide();
    },
    onFocus: (e: FocusEvent) => {
      (el.props.onFocus as ((ev: FocusEvent) => void) | undefined)?.(e);
      showAt(e);
    },
    onBlur: (e: FocusEvent) => {
      (el.props.onBlur as ((ev: FocusEvent) => void) | undefined)?.(e);
      hide();
    },
  });
}
