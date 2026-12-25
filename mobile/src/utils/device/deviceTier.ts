import { Platform } from 'react-native';
import * as Device from 'expo-device';
import {
  resolveDeviceTierProfile,
  type DeviceTier,
  type DeviceTierProfile,
} from './deviceTierCore';

export { resolveDeviceTierProfile, type DeviceTier, type DeviceTierProfile };

let cachedProfile: DeviceTierProfile | null = null;

/**
 * Perfil de hardware cacheado em memória para ajustar densidade de efeitos/listas
 * sem desativar animações nem fluidez visual.
 */
export function getDeviceTierProfile(): DeviceTierProfile {
  if (!cachedProfile) {
    cachedProfile = resolveDeviceTierProfile({
      os: Platform.OS,
      totalMemoryBytes: Device.totalMemory,
      deviceYearClass: Device.deviceYearClass,
    });
  }
  return cachedProfile;
}
