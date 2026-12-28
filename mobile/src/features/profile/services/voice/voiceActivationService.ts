import { getPlatformOS } from '../../../../utils/device/platformInfo';

export interface VoiceActivationStatus {
  isDefaultAssistant: boolean;
}

interface VitoAssistantNativeModule {
  isVitoDefaultAssistant: () => Promise<boolean>;
  requestDefaultAssistantRole: () => Promise<boolean>;
  openAssistantSettings: () => Promise<boolean>;
}

function getVitoAssistantNativeModule(): VitoAssistantNativeModule | undefined {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const RN = require('react-native');
    return RN?.NativeModules?.VitoAssistantModule;
  } catch {
    const g = globalThis as { NativeModules?: { VitoAssistantModule?: VitoAssistantNativeModule } };
    return g?.NativeModules?.VitoAssistantModule;
  }
}

export const voiceActivationService = {
  isSupported(): boolean {
    const os = getPlatformOS();
    const mod = getVitoAssistantNativeModule();
    return os === 'android' && !!mod;
  },

  async isVitoDefaultAssistant(): Promise<boolean> {
    if (!this.isSupported()) {
      return false;
    }
    const mod = getVitoAssistantNativeModule();
    if (!mod) {
      return false;
    }
    try {
      return await mod.isVitoDefaultAssistant();
    } catch {
      return false;
    }
  },

  async requestDefaultAssistantRole(): Promise<boolean> {
    if (!this.isSupported()) {
      return false;
    }
    const mod = getVitoAssistantNativeModule();
    if (!mod) {
      return false;
    }
    try {
      return await mod.requestDefaultAssistantRole();
    } catch {
      return false;
    }
  },

  async openAssistantSettings(): Promise<boolean> {
    if (!this.isSupported()) {
      return false;
    }
    const mod = getVitoAssistantNativeModule();
    if (!mod) {
      return false;
    }
    try {
      return await mod.openAssistantSettings();
    } catch {
      return false;
    }
  },
};
