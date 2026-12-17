import { createContext, useContext } from 'react';
import type { DataRow } from './types';

/** DOMRect-like anchor for the Center Code popover. */
export type CenterInfoAnchor = Pick<DOMRect, 'top' | 'left' | 'bottom' | 'right' | 'width' | 'height'>;

export type CenterInfoOpenHandler = ((row: DataRow, anchor: CenterInfoAnchor) => void) | null;

export const CenterInfoClickContext = createContext<CenterInfoOpenHandler>(null);

export function useCenterInfoClick() {
  return useContext(CenterInfoClickContext);
}
