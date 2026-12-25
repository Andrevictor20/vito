export type ScreenSizeClass = 'compact' | 'phone' | 'tablet' | 'desktop';

export interface ResponsiveLayout {
  width: number;
  height: number;
  sizeClass: ScreenSizeClass;
  isCompact: boolean;
  isTablet: boolean;
  isDesktop: boolean;
  isLandscape: boolean;
  /** Padding horizontal padrão da tela */
  gutter: number;
  /** Largura máxima do conteúdo principal (undefined em phones para ocupar 100%) */
  contentMaxWidth: number | undefined;
  /** Largura máxima para sheets/modais/drawers em tablets */
  sheetMaxWidth: number | undefined;
  /** Largura máxima para drawers laterais */
  drawerWidth: number;
  /** Largura máxima da dock flutuante */
  dockMaxWidth: number;
  /** Escala de fonte sugerida para headers/títulos em telas pequenas */
  titleScale: number;
  /** Padding inferior extra para limpar a dock flutuante */
  dockClearance: number;
}

/**
 * Calcula métricas de layout responsivo puras (compatível com testes Node sem RN runtime).
 */
export function getResponsiveLayout(width: number, height: number): ResponsiveLayout {
  const safeW = Number.isFinite(width) && width > 0 ? width : 390;
  const safeH = Number.isFinite(height) && height > 0 ? height : 844;
  const isLandscape = safeW > safeH;

  let sizeClass: ScreenSizeClass = 'phone';
  if (safeW < 375) {
    sizeClass = 'compact';
  } else if (safeW >= 1024) {
    sizeClass = 'desktop';
  } else if (safeW >= 600) {
    sizeClass = 'tablet';
  }

  const isCompact = sizeClass === 'compact';
  const isTablet = sizeClass === 'tablet' || sizeClass === 'desktop';
  const isDesktop = sizeClass === 'desktop';

  const gutter = isCompact ? 14 : isDesktop ? 32 : isTablet ? 24 : 20;
  const contentMaxWidth = isDesktop ? 820 : isTablet ? 700 : undefined;
  const sheetMaxWidth = isTablet ? 520 : undefined;
  const drawerWidth = isTablet ? 360 : Math.min(safeW * 0.84, 340);
  const dockMaxWidth = isCompact ? safeW - 20 : isTablet ? 480 : safeW - 28;
  const titleScale = isCompact ? 0.88 : 1;
  const dockClearance = isCompact ? 116 : isTablet ? 124 : 128;

  return {
    width: safeW,
    height: safeH,
    sizeClass,
    isCompact,
    isTablet,
    isDesktop,
    isLandscape,
    gutter,
    contentMaxWidth,
    sheetMaxWidth,
    drawerWidth,
    dockMaxWidth,
    titleScale,
    dockClearance,
  };
}

/**
 * Helper puro para gerar containerStyle centralizado em tablets e confortável em telas pequenas.
 */
export function getCenteredContentStyle(
  layout: Pick<ResponsiveLayout, 'gutter' | 'contentMaxWidth'>
) {
  return {
    width: '100%' as const,
    maxWidth: layout.contentMaxWidth,
    alignSelf: 'center' as const,
    paddingHorizontal: layout.gutter,
  };
}
