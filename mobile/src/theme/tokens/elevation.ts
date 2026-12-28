/**
 * elevation.ts — Sombras discretas apenas para superfícies flutuantes.
 * Conteúdo estático no Vito v6 usa contraste tonal (elevation: 0).
 */

export const shadowTokens = {
  level0: { shadowOpacity: 0, elevation: 0 },
  level1: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.025, shadowRadius: 2, elevation: 1 },
  level2: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.12, shadowRadius: 8, elevation: 3 },
  level3: { shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.08, shadowRadius: 24, elevation: 5 },
  level4: { shadowColor: '#000', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.11, shadowRadius: 32, elevation: 8 },
  level5: { shadowColor: '#000', shadowOffset: { width: 0, height: 12 }, shadowOpacity: 0.25, shadowRadius: 36, elevation: 12 },
  subtle: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.025, shadowRadius: 2, elevation: 1 },
  floating: { shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.08, shadowRadius: 24, elevation: 6 },
};
