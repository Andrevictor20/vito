export type DeviceTier = 'lite' | 'balanced' | 'high';

export interface DeviceTierInput {
  os: string;
  totalMemoryBytes?: number | null;
  deviceYearClass?: number | null;
}

export interface DeviceTierProfile {
  tier: DeviceTier;
  /** Número de partículas no burst de conclusão (mantém VFX bonito em todos os tiers). */
  vfxParticleCount: number;
  /** Batching de FlatList calibrado por memória. */
  listInitialNumToRender: number;
  listMaxToRenderPerBatch: number;
  listWindowSize: number;
}

const GB = 1024 * 1024 * 1024;

/**
 * Classifica o aparelho de forma pura (compatível com testes Node sem RN runtime).
 * Nunca desativa animações; apenas calibra densidade de efeitos e janela de listas.
 */
export function resolveDeviceTierProfile(input: DeviceTierInput): DeviceTierProfile {
  const mem = input.totalMemoryBytes ?? null;
  const year = input.deviceYearClass ?? null;
  const isAndroid = input.os === 'android';

  let tier: DeviceTier = isAndroid ? 'balanced' : 'high';

  if (mem !== null && mem > 0 && mem < 3.5 * GB) {
    tier = 'lite';
  } else if (year !== null && year > 0 && year < 2021) {
    tier = 'lite';
  } else if (isAndroid && ((mem !== null && mem >= 7.5 * GB) || (year !== null && year >= 2023))) {
    tier = 'high';
  } else if (!isAndroid && mem !== null && mem > 0 && mem < 3 * GB) {
    tier = 'balanced';
  }

  if (tier === 'lite') {
    return {
      tier,
      vfxParticleCount: 6,
      listInitialNumToRender: 8,
      listMaxToRenderPerBatch: 5,
      listWindowSize: 5,
    };
  }

  if (tier === 'balanced') {
    return {
      tier,
      vfxParticleCount: 10,
      listInitialNumToRender: 10,
      listMaxToRenderPerBatch: 7,
      listWindowSize: 7,
    };
  }

  return {
    tier,
    vfxParticleCount: 12,
    listInitialNumToRender: 12,
    listMaxToRenderPerBatch: 8,
    listWindowSize: 9,
  };
}
