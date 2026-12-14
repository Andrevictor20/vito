import {
  markPostLoginPermsPrompted,
  type PostLoginPermissionPrefs,
} from '../utils/onboardingStorage';

export interface NativePermissionsDeps {
  requestNotifications?: () => Promise<{ granted: boolean }>;
  syncPushToken?: () => Promise<unknown>;
  requestCalendar?: () => Promise<boolean>;
  markPrompted?: (prefs: PostLoginPermissionPrefs) => Promise<void>;
}

/**
 * Solicita diretamente as permissões nativas do sistema operacional no primeiro login,
 * em sequência (Notificações → Calendário) para evitar sobreposição de diálogos nativos
 * e eliminar a tela intermediária do app. Microfone segue sob demanda no uso de voz.
 */
export async function requestFirstLoginNativePermissions(
  deps?: NativePermissionsDeps
): Promise<PostLoginPermissionPrefs> {
  const requestNotifications =
    deps?.requestNotifications ??
    (async () =>
      (await import('../../notifications/services/notificationService')).notificationService.requestPermissions());
  const syncPushToken =
    deps?.syncPushToken ??
    (async () =>
      (await import('../../notifications/services/notificationService')).notificationService.syncPushTokenWithBackend());
  const requestCalendar =
    deps?.requestCalendar ??
    (async () =>
      (await import('../../calendar/services/nativeCalendarService')).nativeCalendarService.requestPermissions());
  const markPrompted = deps?.markPrompted ?? markPostLoginPermsPrompted;

  const notifRes = await requestNotifications().catch(() => ({ granted: false }));
  const notifGranted = Boolean(notifRes?.granted);
  await syncPushToken().catch(() => undefined);

  const calGranted = Boolean(await requestCalendar().catch(() => false));
  const prefs: PostLoginPermissionPrefs = {
    notif: notifGranted,
    cal: calGranted,
    mic: false,
  };

  await markPrompted(prefs).catch(() => undefined);
  return prefs;
}
