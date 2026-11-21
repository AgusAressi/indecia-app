/**
 * Decisión de Agus (21/11/2026, C1): si el menú es más alto que la pantalla, la barra se desplaza sola hasta el ítem
 * activo. Función pura para poder probarla sin DOM: devuelve el `scrollTop` de la barra que deja visible el ítem, con un
 * margen, o el mismo valor si ya se ve entero. Todas las medidas en px; `itemTop` y `viewTop`, en coordenadas de la
 * ventana (`getBoundingClientRect`).
 */
export function revealScrollTop({ scrollTop, viewTop, viewHeight, itemTop, itemHeight, margin = 8 }: {
  scrollTop: number; viewTop: number; viewHeight: number; itemTop: number; itemHeight: number; margin?: number;
}): number {
  const top = itemTop - viewTop;
  const bottom = top + itemHeight;
  if (top < margin) return Math.max(0, scrollTop + top - margin);
  if (bottom > viewHeight - margin) return scrollTop + bottom - viewHeight + margin;
  return scrollTop;
}
