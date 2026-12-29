import * as Location from 'expo-location';
import { shouldAttachLocation } from './locationKeywords';

export { shouldAttachLocation };

export interface UserLocationCoords {
  lat: number;
  lng: number;
}

const LOCATION_CACHE_TTL_MS = 5 * 60 * 1000;
const LOCATION_TIMEOUT_MS = 4000;

let cachedCoords: UserLocationCoords | null = null;
let cachedAt = 0;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch(() => {
        clearTimeout(timer);
        resolve(null);
      });
  });
}

/**
 * Obtém coordenadas GPS em primeiro plano apenas quando a mensagem precisa de localização.
 * Usa cache de 5 min e timeout de 4s para nunca travar o envio do chat.
 */
export async function getForegroundLocationIfRelevant(text: string): Promise<UserLocationCoords | undefined> {
  if (!shouldAttachLocation(text)) {
    return undefined;
  }
  const now = Date.now();
  if (cachedCoords && now - cachedAt < LOCATION_CACHE_TTL_MS) {
    return cachedCoords;
  }
  try {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== 'granted') {
      return undefined;
    }
    const pos = await withTimeout(
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      LOCATION_TIMEOUT_MS
    );
    if (!pos?.coords) {
      return cachedCoords || undefined;
    }
    cachedCoords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    cachedAt = Date.now();
    return cachedCoords;
  } catch {
    return cachedCoords || undefined;
  }
}
