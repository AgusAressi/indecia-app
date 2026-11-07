import { createContext, type RefObject } from 'react';

// Los menús del panel se portalean a su shell para compartir el foco modal.
export const OverlayHostContext = createContext<RefObject<HTMLDivElement | null> | null>(null);
