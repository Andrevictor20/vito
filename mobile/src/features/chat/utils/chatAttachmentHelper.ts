import { Alert } from 'react-native';
import type { ChatAttachmentOption } from '../components/ChatAttachmentSheet';

export interface PickedImageAttachment {
  uri: string;
  base64?: string;
  mime?: string;
}

interface ImagePickerLike {
  MediaTypeOptions: { Images: unknown };
  requestCameraPermissionsAsync: () => Promise<{ granted: boolean }>;
  requestMediaLibraryPermissionsAsync: () => Promise<{ granted: boolean }>;
  launchCameraAsync: (opts: Record<string, unknown>) => Promise<{
    canceled: boolean;
    assets?: Array<{ uri: string; base64?: string | null; mimeType?: string | null }> | null;
  }>;
  launchImageLibraryAsync: (opts: Record<string, unknown>) => Promise<{
    canceled: boolean;
    assets?: Array<{ uri: string; base64?: string | null; mimeType?: string | null }> | null;
  }>;
}

/** Solicita permissão e seleciona uma foto da câmera ou galeria para envio no Chat. */
export async function pickChatImageAttachment(
  option: ChatAttachmentOption,
  imagePicker: ImagePickerLike | null | undefined,
): Promise<PickedImageAttachment | null> {
  if (!imagePicker) {
    Alert.alert('Anexos', 'Módulo de mídia não disponível neste ambiente.');
    return null;
  }
  try {
    const useCamera = option === 'camera';
    const perm = useCamera
      ? await imagePicker.requestCameraPermissionsAsync()
      : await imagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(
        useCamera ? 'Permissão da Câmera' : 'Permissão de Fotos',
        useCamera
          ? 'Conceda permissão da câmera para fotografar boletos, convites ou anotações.'
          : 'Conceda permissão da galeria para enviar comprovantes ou prints.',
      );
      return null;
    }
    const opts = {
      mediaTypes: imagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      quality: 0.8,
      base64: true,
    };
    const res = useCamera
      ? await imagePicker.launchCameraAsync(opts)
      : await imagePicker.launchImageLibraryAsync(opts);
    if (!res.canceled && res.assets?.[0]) {
      const asset = res.assets[0];
      return {
        uri: asset.uri,
        base64: asset.base64 ?? undefined,
        mime: asset.mimeType ?? undefined,
      };
    }
  } catch {
    Alert.alert('Erro', 'Não foi possível carregar a imagem selecionada.');
  }
  return null;
}
